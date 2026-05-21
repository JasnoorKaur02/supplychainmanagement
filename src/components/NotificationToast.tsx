import React from 'react';
import { ToastMessage } from '../types';
import { CheckCircle2, AlertOctagon, Info, AlertTriangle, X } from 'lucide-react';

interface ToastContainerProps {
  toasts: ToastMessage[];
  removeToast: (id: string) => void;
}

export const NotificationToast: React.FC<ToastContainerProps> = ({ toasts, removeToast }) => {
  return (
    <div id="toast-container" className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 max-w-md w-full">
      {toasts.map((toast) => {
        let Icon = Info;
        let bgStyle = 'bg-white border-zinc-200 text-zinc-900';
        let iconColor = 'text-blue-500';

        switch (toast.type) {
          case 'success':
            Icon = CheckCircle2;
            bgStyle = 'bg-white border-emerald-100 text-zinc-900 shadow-sm shadow-emerald-50';
            iconColor = 'text-emerald-500';
            break;
          case 'error':
            Icon = AlertOctagon;
            bgStyle = 'bg-white border-rose-100 text-zinc-900 shadow-sm shadow-rose-50';
            iconColor = 'text-rose-500';
            break;
          case 'warning':
            Icon = AlertTriangle;
            bgStyle = 'bg-white border-amber-100 text-zinc-900 shadow-sm shadow-amber-50';
            iconColor = 'text-amber-500';
            break;
          case 'info':
            Icon = Info;
            bgStyle = 'bg-white border-zinc-200 text-zinc-900 shadow-sm';
            iconColor = 'text-indigo-500';
            break;
        }

        return (
          <div
            key={toast.id}
            id={`toast-${toast.id}`}
            className={`flex items-start gap-3 p-4 rounded-xl border ${bgStyle} shadow-lg transition-all duration-300 transform translate-y-0 opacity-100 `}
          >
            <div className={`p-0.5 rounded-md ${iconColor} mt-0.5`}>
              <Icon size={18} />
            </div>
            <div className="flex-1 text-sm font-medium pr-1">
              {toast.text}
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-zinc-400 hover:text-zinc-600 transition-colors rounded-lg p-0.5 hover:bg-zinc-50"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
