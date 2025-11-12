import React from 'react';

const EditBar: React.FC = () => {
  return (
    <div className="timeline-editbar">
      <div className="tool-group">
        <button className="editbar-btn" data-tooltip="Undo">↩️</button>
        <button className="editbar-btn" data-tooltip="Redo">↪️</button>
      </div>
      <div className="tool-group">
        <button className="editbar-btn active" data-tooltip="Select">↖️</button>
        <button className="editbar-btn" data-tooltip="Trim">✂️</button>
        <button className="editbar-btn" data-tooltip="Split">🔪</button>
      </div>
      <div className="tool-group utility-export-tools">
        <button className="editbar-btn primary-btn" data-tooltip="Export">Export</button>
      </div>
    </div>
  );
};

export default EditBar;