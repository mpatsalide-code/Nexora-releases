import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, FileText, Loader2, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';

const ACCEPTED_FILE_PATTERN = /\.(m3u8?|txt)$/i;

function formatFileSize(size) {
  if (!Number.isFinite(size) || size <= 0) return 'Local playlist';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AnimatedPlaylistUpload({ onImport, disabled = false }) {
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const reduceMotion = useReducedMotion();

  function selectFile(nextFile) {
    if (!nextFile) return;
    setResult(null);
    if (!ACCEPTED_FILE_PATTERN.test(nextFile.name)) {
      setFile(null);
      setError('Choose an M3U, M3U8, or TXT playlist file.');
      return;
    }
    setError('');
    setFile(nextFile);
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function handleImport() {
    if (!file || isImporting || disabled) return;
    setIsImporting(true);
    setError('');
    try {
      const importResult = await onImport(file);
      setResult(importResult || { name: file.name });
    } catch (importError) {
      setError(importError.message || 'Could not import this playlist.');
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <section className="playlist-upload-card" aria-label="Import playlist file">
      <input
        ref={inputRef}
        className="playlist-upload-input"
        type="file"
        accept=".m3u,.m3u8,.txt,audio/x-mpegurl,audio/mpegurl"
        disabled={disabled || isImporting}
        onChange={(event) => selectFile(event.target.files?.[0])}
      />

      <AnimatePresence mode="wait" initial={false}>
        {result ? (
          <motion.div key="success" className="playlist-upload-success" initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
            <span><CheckCircle2 size={28} /></span>
            <div>
              <strong>Playlist imported</strong>
              <small>{result.count?.toLocaleString?.() || 0} entries added from {file?.name}</small>
            </div>
            <button type="button" onClick={reset}>Import another</button>
          </motion.div>
        ) : (
          <motion.div key="upload" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button
              type="button"
              className={`playlist-upload-dropzone ${isDragging ? 'is-dragging' : ''}`}
              disabled={disabled || isImporting}
              onClick={() => inputRef.current?.click()}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                selectFile(event.dataTransfer.files?.[0]);
              }}
            >
              <span className="playlist-upload-orbit" aria-hidden="true">
                <motion.span animate={isDragging && !reduceMotion ? { y: [0, -7, 0] } : { y: 0 }} transition={{ repeat: Infinity, duration: 1.1 }}><FileText size={24} /></motion.span>
                <motion.span animate={isDragging && !reduceMotion ? { y: [0, 7, 0] } : { y: 0 }} transition={{ repeat: Infinity, duration: 1.1 }}><UploadCloud size={27} /></motion.span>
              </span>
              <strong>{isDragging ? 'Drop your playlist here' : 'Drag and drop an M3U playlist'}</strong>
              <small>or click to browse · M3U, M3U8, TXT</small>
            </button>

            <AnimatePresence initial={false}>
              {file ? (
                <motion.div className="playlist-upload-file" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                  <span><FileText size={20} /></span>
                  <div><strong title={file.name}>{file.name}</strong><small>{formatFileSize(file.size)} · Ready to import</small></div>
                  <button type="button" onClick={reset} disabled={isImporting} aria-label={`Remove ${file.name}`}><X size={16} /></button>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {isImporting ? <div className="playlist-upload-progress" role="status"><span /><Loader2 size={17} />Reading and indexing playlist…</div> : null}
            {error ? <p className="playlist-upload-error" role="alert">{error}</p> : null}

            <button type="button" className="tool-button playlist-upload-action" disabled={!file || disabled || isImporting} onClick={handleImport}>
              {isImporting ? <Loader2 size={17} className="nexora-search-spinner" /> : <UploadCloud size={17} />}
              {isImporting ? 'Importing…' : 'Import playlist'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
