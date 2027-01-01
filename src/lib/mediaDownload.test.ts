import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getFileBadgeLabel,
  getFileExtension,
  inferFileNameFromUrl,
  isAudioAttachment,
  isImageAttachment,
  isVideoAttachment,
  normalizeStreamUrl,
  resolveMediaUrl,
  resolveMimeType,
} from './mediaDownload';

test('resolveMimeType maps APK, PDF, docs, archives, and media even when OS sends empty/octet-stream MIME', () => {
  assert.equal(resolveMimeType('imo-alpha.apk', ''), 'application/vnd.android.package-archive');
  assert.equal(
    resolveMimeType('release.apk', 'application/octet-stream'),
    'application/vnd.android.package-archive'
  );
  assert.equal(resolveMimeType('report.pdf', 'application/octet-stream'), 'application/pdf');
  assert.equal(resolveMimeType('clip.mp4', ''), 'video/mp4');
  assert.equal(resolveMimeType('song.mp3', ''), 'audio/mpeg');
  assert.equal(resolveMimeType('photo.webp', ''), 'image/webp');
  assert.equal(
    resolveMimeType('notes.docx', 'application/octet-stream'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  assert.equal(resolveMimeType('archive.zip', ''), 'application/zip');
  assert.equal(resolveMimeType('custom.bin', 'application/x-custom'), 'application/x-custom');
});

test('getFileBadgeLabel returns concise badges for APK, PDF, DOC, XLS, PPT, and ZIP', () => {
  assert.equal(getFileBadgeLabel('app-debug.apk'), 'APK');
  assert.equal(getFileBadgeLabel('invoice.pdf'), 'PDF');
  assert.equal(getFileBadgeLabel('letter.docx'), 'DOC');
  assert.equal(getFileBadgeLabel('budget.xlsx'), 'XLS');
  assert.equal(getFileBadgeLabel('slides.pptx'), 'PPT');
  assert.equal(getFileBadgeLabel('bundle.7z'), 'ZIP');
  assert.equal(getFileBadgeLabel('noext'), 'FILE');
});

test('attachment kind detectors classify images, videos, and audio by MIME or extension', () => {
  assert.equal(getFileExtension('photo.JPG?v=1'), 'jpg');
  assert.equal(isImageAttachment('pic.png', ''), true);
  assert.equal(isVideoAttachment('movie.mp4', 'application/octet-stream'), true);
  assert.equal(isVideoAttachment('clip.mkv', ''), true);
  assert.equal(isAudioAttachment('voice.m4a', ''), true);
  assert.equal(isVideoAttachment('app.apk', 'application/vnd.android.package-archive'), false);
  assert.equal(isImageAttachment('doc.pdf', 'application/pdf'), false);
});

test('resolveMediaUrl leaves absolute/blob/data URLs untouched', () => {
  assert.equal(resolveMediaUrl('https://example.com/a.pdf'), 'https://example.com/a.pdf');
  assert.equal(resolveMediaUrl('blob:https://example.com/123'), 'blob:https://example.com/123');
  assert.equal(resolveMediaUrl('data:image/png;base64,abc'), 'data:image/png;base64,abc');
  assert.equal(resolveMediaUrl(''), '');
});

test('normalizeStreamUrl converts Google Drive and Dropbox links to direct stream URLs and rejects unsafe schemes', () => {
  assert.equal(
    normalizeStreamUrl('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK'
  );
  assert.equal(
    normalizeStreamUrl('https://www.dropbox.com/s/xyz/app.apk?dl=0'),
    'https://www.dropbox.com/s/xyz/app.apk?raw=1'
  );
  assert.equal(normalizeStreamUrl('/api/uploads/0123456789abcdef01234567.mp4'), '/api/uploads/0123456789abcdef01234567.mp4');
  assert.equal(normalizeStreamUrl('javascript:alert(1)'), null);
  assert.equal(normalizeStreamUrl('data:text/html,<script>'), null);
});

test('inferFileNameFromUrl extracts readable names for direct links, Dropbox, and Drive', () => {
  assert.equal(inferFileNameFromUrl('https://cdn.example.com/files/imo-alpha.apk'), 'imo-alpha.apk');
  assert.equal(inferFileNameFromUrl('https://www.dropbox.com/s/xyz/report.pdf?raw=1'), 'report.pdf');
  assert.equal(inferFileNameFromUrl('https://drive.google.com/uc?export=download&id=123'), 'Google Drive File');
});
