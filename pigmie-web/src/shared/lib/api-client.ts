/// <reference types="vite/client" />
import axios from 'axios';
import { supabase } from './supabase';

export interface Notification {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  read?: boolean;
  createdAt: string;
  type: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
}

declare module 'axios' {
  export interface AxiosRequestConfig {
    expectedAuthUserId?: string;
  }

  export interface AxiosInstance {
    loans: {
      restructureLoan: (id: string, data: { fromInstallmentNumber: number; newTenure: number; reason?: string }) => Promise<any>;
      downloadLoanStatement: (id: string) => Promise<Blob>;
    };
    collections: {
      reverseCollection: (id: string, data: { reason: string }) => Promise<any>;
    };
    notifications: {
      getNotifications: (params?: { page?: number; limit?: number }) => Promise<Notification[]>;
      markAsRead: (id: string) => Promise<{ id: string; isRead: boolean }>;
      markAllAsRead: () => Promise<{ count: number }>;
      getVapidPublicKey: () => Promise<{ publicKey?: string }>;
      subscribe: (subscription: PushSubscriptionJSON) => Promise<{ success: boolean }>;
      unsubscribe: (subscription: PushSubscriptionJSON) => Promise<{ success: boolean }>;
      sendSms: (data: { phone: string; message: string }) => Promise<{ success: boolean }>;
      sendBulkReminders: (data: { recipients: { phone: string; message: string }[] }) => Promise<{ success: boolean; count: number; sent: number; failed: number }>;
    };
    customers: {
      downloadPassbook: (id: string) => Promise<Blob>;
      updateKycStatus: (id: string, status: string) => Promise<any>;
      getKycSummary: () => Promise<any>;
    };
    portal: {
      downloadPassbook: () => Promise<Blob>;
      downloadLoanStatement: (id: string) => Promise<Blob>;
    };
  }
}

export const apiClient = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api/v1' });

apiClient.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  if (config.expectedAuthUserId && data.session?.user.id !== config.expectedAuthUserId) {
    throw new Error('Your account changed. Sign in to the account that saved this collection to sync it.');
  }
  if (data.session?.access_token) {
    config.headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Optionally handle global errors (e.g., 401 logout)
    return Promise.reject(error);
  }
);

apiClient.loans = {
  restructureLoan: (id: string, data: { fromInstallmentNumber: number; newTenure: number; reason?: string }) => 
    apiClient.post(`/loans/${id}/restructure`, data).then((res) => res.data),
  downloadLoanStatement: async (id: string) => {
    const response = await apiClient.get(`/loans/${id}/statement`, {
      responseType: 'blob',
    });
    return response.data;
  },
};

apiClient.collections = {
  reverseCollection: (id: string, data: { reason: string }) =>
    apiClient.post(`/collections/${id}/reverse`, data).then((res) => res.data),
};

apiClient.notifications = {
  getNotifications: (params) =>
    apiClient.get('/notifications', { params }).then((res) => {
      const items = res.data?.data ?? res.data;
      if (!Array.isArray(items)) return [];
      return items.map((item: Notification) => ({
        ...item,
        isRead: Boolean(item.isRead ?? item.read),
      }));
    }),
  markAsRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((res) => res.data),
  markAllAsRead: () => apiClient.patch('/notifications/read-all').then((res) => res.data),
  getVapidPublicKey: () => apiClient.get('/notifications/vapid-public-key').then((res) => res.data),
  subscribe: (subscription: PushSubscriptionJSON) => apiClient.post('/notifications/subscribe', subscription).then((res) => res.data),
  unsubscribe: (subscription: PushSubscriptionJSON) => apiClient.post('/notifications/unsubscribe', subscription).then((res) => res.data),
  sendSms: (data: { phone: string; message: string }) => apiClient.post('/notifications/send-sms', data).then((res) => res.data),
  sendBulkReminders: (data: { recipients: { phone: string; message: string }[] }) => apiClient.post('/notifications/send-bulk-reminders', data).then((res) => res.data),
};

apiClient.customers = {
  downloadPassbook: async (id: string) => {
    const response = await apiClient.get(`/customers/${id}/passbook`, {
      responseType: 'blob',
    });
    return response.data;
  },
  updateKycStatus: (id: string, status: string) => 
    apiClient.patch(`/customers/${id}/kyc-status`, { status }).then(res => res.data),
  getKycSummary: () => 
    apiClient.get('/customers/kyc-summary').then(res => res.data),
};

apiClient.portal = {
  downloadPassbook: async () => {
    const response = await apiClient.get(`/portal/passbook`, {
      responseType: 'blob',
    });
    return response.data;
  },
  downloadLoanStatement: async (id: string) => {
    const response = await apiClient.get(
      `/portal/loans/${encodeURIComponent(id)}/statement`,
      {
        responseType: 'blob',
      },
    );
    return response.data;
  },
};
