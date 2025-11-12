import React, { useEffect, useState } from 'react';
import { stateManager, GalleryAsset } from '../../core/stateManager';

interface GalleryProps {
  openLightbox: (src: string, type: 'image' | 'video' | 'audio') => void;
  showContextMenu: (e: React.MouseEvent, items: { label: string; action: string; payload?: any }[]) => void;
}

const Gallery: React.FC<GalleryProps> = ({ openLightbox, showContextMenu }) => {
  const [assets, setAssets] = useState<GalleryAsset[]>([]);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'audio'>('all');

  useEffect(() => {
    const galleryAssets = JSON.parse(localStorage.getItem('gallery') || '[]');
    setAssets(galleryAssets);
  }, []);

  const filteredAssets = assets.filter(asset => {
    if (filter === 'all') return true;
    return asset.type === filter;
  });

  const handleContextMenu = (e: React.MouseEvent, asset: GalleryAsset) => {
    showContextMenu(e, [
      { label: 'Download', action: 'download-gallery-asset', payload: { assetId: asset.id } },
      { label: 'Delete', action: 'delete-gallery-asset', payload: { assetId: asset.id } },
    ]);
  };

  return (
    <div id="gallery-container">
      <div className="gallery-filters">
        <button className={`gallery-filter-btn ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>All</button>
        <button className={`gallery-filter-btn ${filter === 'image' ? 'active' : ''}`} onClick={() => setFilter('image')}>Images</button>
        <button className={`gallery-filter-btn ${filter === 'video' ? 'active' : ''}`} onClick={() => setFilter('video')}>Videos</button>
        <button className={`gallery-filter-btn ${filter === 'audio' ? 'active' : ''}`} onClick={() => setFilter('audio')}>Audio</button>
      </div>
      <div className="gallery-grid">
        {filteredAssets.map(asset => (
          <div
            key={asset.id}
            className="gallery-item"
            onClick={() => openLightbox(asset.thumbnail, asset.type)}
            onContextMenu={(e) => handleContextMenu(e, asset)}
          >
            <img src={asset.thumbnail} alt={asset.name} />
          </div>
        ))}
      </div>
    </div>
  );
};

export default Gallery;