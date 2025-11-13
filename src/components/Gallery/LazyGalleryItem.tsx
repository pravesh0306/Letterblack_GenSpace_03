import React, { useRef, useState, useEffect } from 'react';

interface LazyGalleryItemProps {
  src: string;
  alt: string;
  onClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

const LazyGalleryItem: React.FC<LazyGalleryItemProps> = ({ src, alt, onClick, onContextMenu }) => {
  const [isVisible, setIsVisible] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target); // Stop observing once visible
          }
        });
      },
      {
        rootMargin: '100px', // Load images when they are 100px near the viewport
      }
    );

    if (imgRef.current) {
      observer.observe(imgRef.current);
    }

    return () => {
      if (imgRef.current) {
        observer.unobserve(imgRef.current);
      }
    };
  }, []);

  return (
    <div
      className="gallery-item"
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      {isVisible ? (
        <img src={src} alt={alt} />
      ) : (
        <div ref={imgRef} className="gallery-item-placeholder" style={{ height: '100%', width: '100%', backgroundColor: '#333' }}>
          {/* Placeholder for lazy loading */}
        </div>
      )}
    </div>
  );
};

export default LazyGalleryItem;