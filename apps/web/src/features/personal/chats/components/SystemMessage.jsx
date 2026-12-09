import { AlertCircle } from 'lucide-react';

export default function SystemMessage({ body }) {
  return (
    <div className="chat-system-msg-wrap">
      <div className="chat-system-msg">
        <AlertCircle size={12} />
        <span>{body}</span>
      </div>
    </div>
  );
}