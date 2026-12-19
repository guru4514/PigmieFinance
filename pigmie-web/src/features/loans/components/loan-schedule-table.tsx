import React from 'react';
import {
  getScheduleStatusMeta,
  normalizeScheduleRowAmounts,
  type ScheduleInstallmentRow,
} from '../lib/loan-schedule-contract';

interface LoanScheduleTableProps {
  payments: ScheduleInstallmentRow[];
}

export const LoanScheduleTable: React.FC<LoanScheduleTableProps> = ({ payments }) => {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card backdrop-blur-md">
      <table className="w-full text-left text-sm text-foreground/90">
        <thead className="bg-muted text-xs uppercase text-muted-foreground border-b border-border">
          <tr>
            <th className="px-6 py-4 font-medium">#</th>
            <th className="px-6 py-4 font-medium">Due Date</th>
            <th className="px-6 py-4 font-medium">Amount</th>
            <th className="px-6 py-4 font-medium">Principal</th>
            <th className="px-6 py-4 font-medium">Interest</th>
            <th className="px-6 py-4 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {payments.map((payment, index) => {
            const amounts = normalizeScheduleRowAmounts(payment);
            const statusMeta = getScheduleStatusMeta(payment.status);
            return (
              <tr key={payment.id} className="hover:bg-muted/60 transition-colors">
                <td className="px-6 py-4 text-muted-foreground">
                  {payment.installmentNumber ?? index + 1}
                </td>
                <td className="px-6 py-4">
                  {new Date(payment.dueDate).toLocaleDateString()}
                </td>
                <td className="px-6 py-4 font-medium text-foreground">
                  ₹{amounts.dueAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </td>
                <td className="px-6 py-4">
                  ₹{amounts.principalComponent.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </td>
                <td className="px-6 py-4">
                  ₹{amounts.interestComponent.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </td>
                <td className="px-6 py-4">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border backdrop-blur-sm whitespace-nowrap ${statusMeta.badgeClassName}`}
                  >
                    {statusMeta.label}
                  </span>
                </td>
              </tr>
            );
          })}
          {payments.length === 0 && (
            <tr>
              <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                No payment schedule available
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
