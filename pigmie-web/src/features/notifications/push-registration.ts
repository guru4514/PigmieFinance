interface BrowserSubscription {
  endpoint: string;
  options?: {
    applicationServerKey?: ArrayBuffer | ArrayBufferView | null;
  };
  toJSON(): PushSubscriptionJSON;
  unsubscribe(): Promise<boolean>;
}

interface RegistrationDependencies {
  currentAccount(): Promise<boolean>;
  existing(): Promise<BrowserSubscription | null>;
  create(): Promise<BrowserSubscription>;
  save(subscription: PushSubscriptionJSON): Promise<unknown>;
  applicationServerKey?: ArrayBuffer | ArrayBufferView | null;
}

interface UnregisterDependencies {
  existing(): Promise<BrowserSubscription | null>;
  remove(subscription: PushSubscriptionJSON): Promise<unknown>;
}

let registrationTail: Promise<unknown> = Promise.resolve();

function toBytes(key: ArrayBuffer | ArrayBufferView | null | undefined): Uint8Array | null {
  if (!key) return null;
  if (key instanceof Uint8Array) return key;
  if (ArrayBuffer.isView(key)) {
    return new Uint8Array(key.buffer, key.byteOffset, key.byteLength);
  }
  return new Uint8Array(key);
}

/** Compare browser PushSubscription applicationServerKey bytes against the current server VAPID key. */
export function applicationServerKeysMatch(
  existingKey: ArrayBuffer | ArrayBufferView | null | undefined,
  expectedKey: ArrayBuffer | ArrayBufferView | null | undefined,
): boolean {
  const existingBytes = toBytes(existingKey);
  const expectedBytes = toBytes(expectedKey);
  if (!existingBytes || !expectedBytes || existingBytes.byteLength !== expectedBytes.byteLength) {
    return false;
  }
  for (let i = 0; i < existingBytes.byteLength; i++) {
    if (existingBytes[i] !== expectedBytes[i]) return false;
  }
  return true;
}

/** Serialize native browser changes across mounted components and account switches. */
export function registerBrowserPush(dependencies: RegistrationDependencies): Promise<void> {
  const operation = registrationTail.catch(() => undefined).then(async () => {
    const requireAccount = async () => {
      if (!await dependencies.currentAccount()) throw new Error('Notification account changed');
    };
    await requireAccount();
    const existing = await dependencies.existing();
    await requireAccount();
    let activeExisting = existing;
    let subscription: BrowserSubscription;
    if (
      existing &&
      dependencies.applicationServerKey &&
      !applicationServerKeysMatch(existing.options?.applicationServerKey, dependencies.applicationServerKey)
    ) {
      if (!await existing.unsubscribe()) throw new Error('Unable to reset browser notifications');
      await requireAccount();
      activeExisting = null;
      subscription = await dependencies.create();
    } else {
      subscription = existing ?? await dependencies.create();
    }
    await requireAccount();
    try {
      await dependencies.save(subscription.toJSON());
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'response' in error
        ? (error.response as { status?: number } | undefined)?.status : undefined;
      // A foreign tenant's subscription is deliberately invisible to the API.
      // Recover by invalidating it at the browser, never by bypassing tenant policies.
      if (!activeExisting || status !== 409) throw error;
      await requireAccount();
      if (!await activeExisting.unsubscribe()) throw new Error('Unable to reset browser notifications');
      await requireAccount();
      const replacement = await dependencies.create();
      await requireAccount();
      if (replacement.endpoint === activeExisting.endpoint) throw new Error('Browser notification reset requires retry');
      await dependencies.save(replacement.toJSON());
    }
  });
  registrationTail = operation;
  return operation;
}

/** Serialized push cleanup helper that unregisters both server and native browser subscriptions. */
export function unregisterBrowserPush(dependencies: UnregisterDependencies): Promise<boolean> {
  const operation = registrationTail.catch(() => undefined).then(async () => {
    const existing = await dependencies.existing();
    if (!existing) return false;
    try {
      await dependencies.remove(existing.toJSON());
    } finally {
      await existing.unsubscribe().catch(() => false);
    }
    return true;
  });
  registrationTail = operation;
  return operation;
}
