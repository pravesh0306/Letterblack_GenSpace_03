import React, { useEffect, useState } from 'react';
import { stateManager, GalleryAsset } from '../../core/stateManager';
import LazyGalleryItem from './LazyGalleryItem'; // Import LazyGalleryItem

interface GalleryProps {
  openLightbox: (src: string, type: 'image' | 'video' | 'audio') => void;
  showContextMenu: (e: React.MouseEvent, items: { label: string; action: string; payload?: any }[]) => void;
}

const Gallery: React.FC<GalleryProps> = ({ openLightbox, showContextMenu }) => {
  const [assets, setAssets] = useState<GalleryAsset[]>([]);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'audio'>('all');

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((uiState) => {
      // Assuming assets are now managed by stateManager
      setAssets(uiState.assets);
    });

    // Also load from localStorage initially if stateManager doesn't have it yet
    if (stateManager.getUIState().assets.length === 0) {
      const galleryAssets = JSON.parse(localStorage.getItem('gallery') || '[]');
      // Add assets to stateManager if they exist in localStorage but not in state
      if (galleryAssets.length > 0) {
        galleryAssets.forEach((asset: GalleryAsset) => stateManager.actions.addAsset(asset));
      }
    }
    
    return () => unsubscribe();
  }, []);

  const filteredAssets = assets.filter(asset => {
    if (filter === 'all') return true;
    // Assuming asset.type is correctly set when added to stateManager
    // For now, we'll use a simple check based on thumbnail extension if type is not explicit
    if (filter === 'image' && (asset.thumbnail.endsWith('.png') || asset.thumbnail.endsWith('.jpg') || asset.thumbnail.endsWith('.jpeg'))) return true;
    if (filter === 'video' && (asset.thumbnail.endsWith('.mp4') || asset.thumbnail.endsWith('.webm'))) return true;
    if (filter === 'audio' && (asset.thumbnail.endsWith('.mp3') || asset.thumbnail.endsWith('.wav'))) return true;
    return false;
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
          <LazyGalleryItem
            key={asset.id}
            src={asset.thumbnail}
            alt={asset.name}
            onClick={() => openLightbox(asset.thumbnail, asset.type || (asset.thumbnail.endsWith('.mp4') || asset.thumbnail.endsWith('.webm') ? 'video' : 'image'))} // Infer type if not explicit
            onContextMenu={(e) => handleContextMenu(e, asset)}
          />
        ))}
      </div>
    </div>
  );
};

export default Gallery;