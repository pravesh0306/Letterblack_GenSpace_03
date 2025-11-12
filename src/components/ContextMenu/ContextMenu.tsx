import React from 'react';

interface ContextMenuProps {
  items: { label: string; action: string; payload?: any }[];
  position: { x: number; y: number };
  onItemClick: (action: string, payload: any) => void;
  onClose: () => void;
}

const ContextMenu: React.FC<ContextMenuProps> = ({ items, position, onItemClick, onClose }) => {
  return (
    <>
      <div id="context-menu-backdrop" onClick={onClose}></div>
      <div
        id="custom-context-menu"
        role="menu"
        tabIndex={-1}
        style={{ top: position.y, left: position.x }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {items.map((item, index) => (
          <button
            key={index}
            role="menuitem"
            className="context-menu-item"
            onClick={() => onItemClick(item.action, item.payload)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
};

export default ContextMenu;