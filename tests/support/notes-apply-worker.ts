import { openDatabase } from '@/server/database/connection';
import { createNotesRepository } from '@/server/modules/ai/infrastructure/drizzle-notes.repository';

const [path, previewId, selectedId] = process.argv.slice(2);
const database = openDatabase(path);
try {
  process.send?.('applying');
  const result = createNotesRepository(database).apply({ previewId, selectedIds: [selectedId] });
  process.send?.(result);
} finally {
  database.close();
  process.disconnect?.();
}
