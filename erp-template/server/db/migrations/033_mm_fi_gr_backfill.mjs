export default {
  id: '033_mm_fi_gr_backfill',
  modules: ['MM', 'FI'],
  tables: [],
  sql() {
    return `UPDATE mm_material_documents
SET gr_clearing_account = '320'
WHERE movement_type = '101'
  AND gr_clearing_account IS NULL
  AND fi_document_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM fi_lines fl
    WHERE fl.document_id = mm_material_documents.fi_document_id
      AND fl.account_code = '320'
      AND fl.credit_minor > 0
  );

UPDATE mm_material_documents
SET gr_clearing_account = '329'
WHERE movement_type = '101'
  AND gr_clearing_account IS NULL
  AND fi_document_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM fi_lines fl
    WHERE fl.document_id = mm_material_documents.fi_document_id
      AND fl.account_code = '329'
      AND fl.credit_minor > 0
  );`;
  },
};
