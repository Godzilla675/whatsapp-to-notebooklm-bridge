import { Router } from 'express';
import { MappingRepository } from '../../db/mappingRepository.js';

export function createMappingRoutes(deps: { mappingRepo: MappingRepository }): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      const mappings = deps.mappingRepo.list();
      res.json(mappings);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const {
        whatsapp_group_id,
        whatsapp_group_name,
        notebook_id,
        notebook_name,
        is_active,
        auto_upload,
        filename_filter,
      } = req.body;

      if (!whatsapp_group_id || !notebook_id) {
        return res.status(400).json({ error: 'WhatsApp Group ID and Notebook ID are required' });
      }

      // Check if existing
      const existing = deps.mappingRepo.findByGroupId(whatsapp_group_id);
      if (existing) {
        // Update existing instead of creating duplicate
        const updated = deps.mappingRepo.update(existing.id, {
          whatsapp_group_name: whatsapp_group_name || existing.whatsapp_group_name,
          notebook_id,
          notebook_name: notebook_name || existing.notebook_name,
          is_active: is_active !== undefined ? is_active : existing.is_active,
          auto_upload: auto_upload !== undefined ? auto_upload : existing.auto_upload,
          filename_filter: filename_filter !== undefined ? filename_filter : existing.filename_filter,
        });
        return res.json(updated);
      }

      const created = deps.mappingRepo.create({
        whatsapp_group_id,
        whatsapp_group_name: whatsapp_group_name || whatsapp_group_id,
        notebook_id,
        notebook_name: notebook_name || 'NotebookLM Notebook',
        is_active: is_active !== undefined ? Number(is_active) : 1,
        auto_upload: auto_upload !== undefined ? Number(auto_upload) : 1,
        filename_filter: filename_filter || null,
      });

      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.put('/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      const updated = deps.mappingRepo.update(id, req.body);
      if (!updated) {
        return res.status(404).json({ error: 'Mapping not found' });
      }
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      const success = deps.mappingRepo.delete(id);
      if (!success) {
        return res.status(404).json({ error: 'Mapping not found' });
      }
      res.json({ success: true, message: 'Mapping deleted' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
