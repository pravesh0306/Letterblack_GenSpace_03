import React from 'react';
import { ErrorEvent } from '../../core/eventBus';
import './SystemLogsModal.css';

interface SystemLogsModalProps {
  isOpen: boolean;
  onClose: () => void;
  errors: ErrorEvent[];
}

const SystemLogsModal: React.FC<SystemLogsModalProps> = ({ isOpen, onClose, errors }) => {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>System Logs</h2>
          <button className="modal-close-btn" onClick={onClose}>&times;</button>
        </div>
        <div className="modal-body">
          <div className="logs-container">
            {errors.map((error, index) => (
              <div key={index} className={`log-entry log-entry-${error.type}`}>
                <span className="log-timestamp">{new Date().toLocaleTimeString()}</span>
                <span className="log-type">{error.type}</span>
                <span className="log-message">{error.message}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SystemLogsModal;