import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { UploadRepository } from '../../db/uploadRepository.js';
import { BridgeController } from '../../bridge/bridgeController.js';
import { UploadStatus } from '../../types.js';

export function createUploadRoutes(deps: {
  uploadRepo: UploadRepository;
  bridge: BridgeController;
  downloadsDir?: string;
}): Router {
  const router = Router();
  const downloadsDir = deps.downloadsDir || path.resolve(process.cwd(), './data/downloads');

  if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, downloadsDir);
    },
    filename: (_req, file, cb) => {
      const uniqueName = `${Date.now()}_${file.originalname.replace(/[/\\?%*:|"<>]/g, '_')}`;
      cb(null, uniqueName);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
    fileFilter: (_req, file, cb) => {
      if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
        cb(null, true);
      } else {
        cb(new Error('Only PDF files are supported for upload'));
      }
    },
  });

  router.get('/', (req, res) => {
    try {
      const status = req.query.status as UploadStatus | undefined;
      const groupId = req.query.groupId as string | undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const offset = req.query.offset ? Number(req.query.offset) : 0;

      const result = deps.uploadRepo.list({ status, groupId, limit, offset });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/file/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      const record = deps.uploadRepo.findById(id);
      if (!record || !record.file_path || !fs.existsSync(record.file_path)) {
        return res.status(404).json({ error: 'PDF file not found on server' });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(record.file_name)}"`);
      const stream = fs.createReadStream(record.file_path);
      stream.pipe(res);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/retry/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      const record = deps.uploadRepo.retry(id);
      if (!record) {
        return res.status(404).json({ error: 'Upload record not found' });
      }

      deps.bridge.emit('upload_queued', record);
      res.json(record);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/manual', upload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No PDF file was provided' });
      }

      const { notebookId, sourceName } = req.body;
      if (!notebookId) {
        return res.status(400).json({ error: 'Notebook ID is required for upload' });
      }

      const record = deps.bridge.manualUpload(
        notebookId,
        req.file.path,
        req.file.originalname,
        req.file.size,
        sourceName || 'Manual Test Upload'
      );

      res.status(201).json(record);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
