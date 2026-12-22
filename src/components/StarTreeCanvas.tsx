import React, { useEffect, useRef } from 'react';
import { GpuStarTreeExperience } from '../engine/gpuStarTree';

export const StarTreeCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const experience = new GpuStarTreeExperience(container);
    return () => {
      experience.dispose();
    };
  }, []);

  return <div ref={containerRef} className="star-tree-stage" />;
};
