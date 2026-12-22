export default {
  id: '003_auth_hardening',
  module: null,
  tables: [],
  sql() {
    return `CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at);`;
  },
};
