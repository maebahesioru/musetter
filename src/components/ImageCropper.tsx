"use client";

import { useState, useRef, useCallback } from "react";
import ReactCrop, { Crop, PixelCrop, centerCrop, makeAspectCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";

interface ImageCropperProps {
  imageSrc: string;
  aspectRatio: number;
  onCropComplete: (croppedImageBlob: Blob) => void;
  onCancel: () => void;
  title: string;
}

function centerAspectCrop(mediaWidth: number, mediaHeight: number, aspect: number) {
  return centerCrop(
    makeAspectCrop({ unit: "%", width: 90 }, aspect, mediaWidth, mediaHeight),
    mediaWidth,
    mediaHeight
  );
}

export function ImageCropper({ imageSrc, aspectRatio, onCropComplete, onCancel, title }: ImageCropperProps) {
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [scale, setScale] = useState(1);
  const [rotate, setRotate] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  const onImageLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const { width, height } = e.currentTarget;
      setCrop(centerAspectCrop(width, height, aspectRatio));
    },
    [aspectRatio]
  );

  const getCroppedImg = useCallback(async (): Promise<Blob | null> => {
    const image = imgRef.current;
    if (!image || !completedCrop) return null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;

    const pixelRatio = window.devicePixelRatio;
    canvas.width = Math.floor(completedCrop.width * scaleX * pixelRatio);
    canvas.height = Math.floor(completedCrop.height * scaleY * pixelRatio);

    ctx.scale(pixelRatio, pixelRatio);
    ctx.imageSmoothingQuality = "high";

    const cropX = completedCrop.x * scaleX;
    const cropY = completedCrop.y * scaleY;

    const rotateRads = (rotate * Math.PI) / 180;
    const centerX = image.naturalWidth / 2;
    const centerY = image.naturalHeight / 2;

    ctx.save();
    ctx.translate(-cropX, -cropY);
    ctx.translate(centerX, centerY);
    ctx.rotate(rotateRads);
    ctx.scale(scale, scale);
    ctx.translate(-centerX, -centerY);
    ctx.drawImage(image, 0, 0);
    ctx.restore();

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.95);
    });
  }, [completedCrop, rotate, scale]);

  const handleApply = async () => {
    const blob = await getCroppedImg();
    if (blob) {
      onCropComplete(blob);
    }
  };

  return (
    <div className="fixed inset-0 bg-black z-[60] flex flex-col">
      {/* ヘッダー */}
      <div className="flex items-center justify-between px-4 py-3 bg-black/80">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full p-2 hover:bg-white/10 transition-colors"
            aria-label="キャンセル"
          >
            <X className="h-5 w-5 text-white" />
          </button>
          <h2 className="text-lg font-bold text-white">{title}</h2>
        </div>
        <button
          type="button"
          onClick={handleApply}
          className="px-4 py-1.5 rounded-full bg-foreground text-background font-bold hover:bg-foreground/90"
        >
          適用
        </button>
      </div>

      {/* 画像エリア */}
      <div className="flex-1 flex items-center justify-center overflow-hidden p-4">
        <ReactCrop
          crop={crop}
          onChange={(_, percentCrop) => setCrop(percentCrop)}
          onComplete={(c) => setCompletedCrop(c)}
          aspect={aspectRatio}
          className="max-h-full"
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt="トリミング対象"
            onLoad={onImageLoad}
            className="cropper-image"
            style={{ transform: `scale(${scale}) rotate(${rotate}deg)` }}
          />
        </ReactCrop>
      </div>

      {/* コントロール */}
      <div className="bg-black/80 px-4 py-4">
        <div className="flex items-center justify-center gap-8">
          {/* ズームアウト */}
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, s - 0.1))}
            className="rounded-full p-3 hover:bg-white/10 transition-colors"
            aria-label="縮小"
          >
            <ZoomOut className="h-6 w-6 text-white" />
          </button>

          {/* ズームスライダー */}
          <input
            type="range"
            min="0.5"
            max="3"
            step="0.1"
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            className="w-48 accent-white"
            aria-label="ズーム"
          />

          {/* ズームイン */}
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, s + 0.1))}
            className="rounded-full p-3 hover:bg-white/10 transition-colors"
            aria-label="拡大"
          >
            <ZoomIn className="h-6 w-6 text-white" />
          </button>

          {/* 回転 */}
          <button
            type="button"
            onClick={() => setRotate((r) => (r - 90) % 360)}
            className="rounded-full p-3 hover:bg-white/10 transition-colors"
            aria-label="回転"
          >
            <RotateCcw className="h-6 w-6 text-white" />
          </button>
        </div>
      </div>
    </div>
  );
}
