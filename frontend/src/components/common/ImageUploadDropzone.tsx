import { useState, useRef, type ChangeEvent, type DragEvent } from "react";
import { uploadMenuItemPhoto } from "../../utils/imageUpload";
import { UploadCloud, Image as ImageIcon, X, CheckCircle2, Loader2, Link2 } from "lucide-react";
import toast from "react-hot-toast";
import { clsx } from "clsx";

interface ImageUploadDropzoneProps {
  value: string;
  onChange: (url: string) => void;
  className?: string;
}

export default function ImageUploadDropzone({
  value,
  onChange,
  className = "",
}: ImageUploadDropzoneProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showManualUrl, setShowManualUrl] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileProcess = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (PNG, JPG, WEBP).");
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);

    try {
      const cdnUrl = await uploadMenuItemPhoto(file, (pct) => {
        setUploadProgress(Math.max(10, pct));
      });
      onChange(cdnUrl);
      toast.success("Photo compressed & saved locally!");
    } catch (err: any) {
      console.error("Image upload failed:", err);
      toast.error(err?.message || "Failed to upload photo locally.");
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileProcess(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileProcess(file);
  };

  const handleRemove = () => {
    onChange("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className={clsx("space-y-2", className)}>
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
          Dish Photo
        </label>
        <button
          type="button"
          onClick={() => setShowManualUrl((v) => !v)}
          className="text-[11px] text-[#2563eb] hover:underline flex items-center gap-1 cursor-pointer font-medium"
        >
          <Link2 className="w-3 h-3" />
          <span>{showManualUrl ? "Upload File instead" : "Paste URL instead"}</span>
        </button>
      </div>

      {showManualUrl ? (
        <input
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/uploads/menu/... or image URL"
          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-100 text-sm focus:outline-none focus:border-[#2563eb] transition-colors"
        />
      ) : value ? (
        // Preview Box when photo is already selected / uploaded
        <div className="relative rounded-xl border border-slate-700 bg-slate-900/60 p-3 flex items-center gap-3">
          <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-slate-800 border border-slate-700 shrink-0 flex items-center justify-center">
            <img
              src={value}
              alt="Dish Preview"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
            <ImageIcon className="w-6 h-6 text-slate-600" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Photo Ready</span>
            </div>
            <p className="text-[11px] text-slate-400 truncate max-w-[240px]">
              {value}
            </p>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="text-[11px] font-semibold text-[#2563eb] hover:underline cursor-pointer"
              >
                Change Photo
              </button>
              <span className="text-slate-600">•</span>
              <button
                type="button"
                onClick={handleRemove}
                disabled={isUploading}
                className="text-[11px] font-semibold text-rose-400 hover:underline cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRemove}
            className="w-7 h-7 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        // Dropzone Box when no photo uploaded yet
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isUploading && fileInputRef.current?.click()}
          className={clsx(
            "rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition-all select-none flex flex-col items-center justify-center gap-2",
            isDragging
              ? "border-[#2563eb] bg-blue-500/10"
              : isUploading
                ? "border-blue-500/50 bg-blue-500/[0.04] cursor-wait"
                : "border-slate-700 hover:border-[#2563eb] bg-slate-900/40 hover:bg-blue-500/[0.02]"
          )}
        >
          {isUploading ? (
            <div className="space-y-2 py-1 w-full max-w-[200px]">
              <Loader2 className="w-6 h-6 text-[#2563eb] animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-200">
                Compressing &amp; Uploading... ({uploadProgress}%)
              </p>
              <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-[#2563eb] h-full transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="w-10 h-10 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-[#2563eb]">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-200">
                  Click to upload dish photo or drag &amp; drop
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  PNG, JPG, WEBP • Auto-compressed to WebP (&lt;150KB)
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/jpg"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
