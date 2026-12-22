export default {
  id: '040_hr',
  module: 'HR',
  tables: ['hr_employees', 'hr_leaves'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const num = isPg ? 'DOUBLE PRECISION' : 'REAL';
    return `CREATE TABLE IF NOT EXISTS hr_employees (
  id ${pk},
  emp_no TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT DEFAULT '',
  department TEXT DEFAULT '',
  position TEXT DEFAULT '',
  salary ${num} NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_leaves (
  id ${pk},
  employee_id INTEGER NOT NULL,
  employee_name TEXT DEFAULT '',
  leave_type TEXT DEFAULT 'ANNUAL',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days ${num} NOT NULL DEFAULT 1,
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  created_at TEXT NOT NULL
);`;
  },
};
