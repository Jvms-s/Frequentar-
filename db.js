// ============================================================
// Banco de dados local (SQLite) - substitui o TiDB Cloud.
// Não precisa instalar nada: usa o SQLite embutido no Node.js
// (requer Node 22.5 ou mais novo). Os dados ficam no arquivo
// data/frequentar.db, criado automaticamente na primeira vez.
// ============================================================
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const dbFile = process.env.DB_FILE || path.join(__dirname, 'data', 'frequentar.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const db = new DatabaseSync(dbFile);
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA journal_mode = WAL');

// ---------- Tabelas ----------
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    senha_hash VARCHAR(255) NOT NULL,
    perfil TEXT NOT NULL CHECK (perfil IN ('admin','professor','aluno')),
    matricula VARCHAR(50),
    mac_address VARCHAR(100),
    ativo INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS turmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome VARCHAR(100) NOT NULL,
    codigo VARCHAR(20) UNIQUE NOT NULL,
    periodo VARCHAR(50),
    horario_inicio TIME DEFAULT '07:00:00',
    horario_fim TIME DEFAULT '12:00:00',
    ano_letivo INTEGER,
    ativo INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS professores_turmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    professor_id INTEGER NOT NULL,
    turma_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT (datetime('now','localtime')),
    FOREIGN KEY(professor_id) REFERENCES usuarios(id),
    FOREIGN KEY(turma_id) REFERENCES turmas(id),
    UNIQUE(professor_id, turma_id)
);
CREATE TABLE IF NOT EXISTS alunos_turmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aluno_id INTEGER NOT NULL,
    turma_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT (datetime('now','localtime')),
    FOREIGN KEY(aluno_id) REFERENCES usuarios(id),
    FOREIGN KEY(turma_id) REFERENCES turmas(id),
    UNIQUE(aluno_id, turma_id)
);
CREATE TABLE IF NOT EXISTS access_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bssid VARCHAR(50) NOT NULL UNIQUE,
    ssid VARCHAR(100) NOT NULL,
    sala VARCHAR(100) NOT NULL,
    predio VARCHAR(100),
    andar INTEGER,
    ip_range VARCHAR(50) DEFAULT '10.0.0.0/8',
    ativo INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS presenca (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aluno_id INTEGER NOT NULL,
    turma_id INTEGER,
    professor_id INTEGER,
    data DATE,
    hora TIME,
    tipo VARCHAR(20) DEFAULT 'wifi',
    status VARCHAR(20) DEFAULT 'presente',
    tempo_conectado INTEGER DEFAULT 0,
    ap_id INTEGER,
    observacao TEXT,
    created_at DATETIME DEFAULT (datetime('now','localtime')),
    FOREIGN KEY(aluno_id) REFERENCES usuarios(id),
    FOREIGN KEY(turma_id) REFERENCES turmas(id),
    FOREIGN KEY(professor_id) REFERENCES usuarios(id),
    FOREIGN KEY(ap_id) REFERENCES access_points(id),
    UNIQUE(aluno_id, data)
);
CREATE TABLE IF NOT EXISTS wifi_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ssid VARCHAR(100) NOT NULL,
    password VARCHAR(255),
    created_at DATETIME DEFAULT (datetime('now','localtime'))
);
`);

// ---------- Dados iniciais (só se o banco estiver vazio) ----------
const totalUsuarios = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n;
if (totalUsuarios === 0) {
    const insUser = db.prepare(
        'INSERT INTO usuarios (nome, email, senha_hash, perfil, matricula) VALUES (?, ?, ?, ?, ?)'
    );
    const admin = insUser.run('Administrador Master', 'admin@escola.com', bcrypt.hashSync('admin123', 10), 'admin', 'ADM001');
    const prof = insUser.run('Professor João Silva', 'professor@escola.com', bcrypt.hashSync('prof123', 10), 'professor', 'PROF001');
    const aluno = insUser.run('Aluno Teste', 'aluno@escola.com', bcrypt.hashSync('aluno123', 10), 'aluno', 'ALU001');
    const turma = db.prepare(
        "INSERT INTO turmas (nome, codigo, periodo, horario_inicio, horario_fim) VALUES ('Informática - 1º Ano', 'INFO1', 'Matutino', '07:00:00', '12:00:00')"
    ).run();
    // Vincula professor e aluno de demonstração à turma, para o sistema já aparecer "vivo"
    db.prepare('INSERT INTO professores_turmas (professor_id, turma_id) VALUES (?, ?)').run(Number(prof.lastInsertRowid), Number(turma.lastInsertRowid));
    db.prepare('INSERT INTO alunos_turmas (aluno_id, turma_id) VALUES (?, ?)').run(Number(aluno.lastInsertRowid), Number(turma.lastInsertRowid));
    console.log('🌱 Banco criado com usuários de demonstração (admin / professor / aluno).');
}

// ---------- Adaptador: faz o SQLite responder como o mysql2 ----------
// Deixa datas/horas no mesmo formato que o MySQL devolvia, para o front-end
// continuar mostrando tudo certo (ex.: sem "voltar um dia" nas datas).
function fixRow(row) {
    const out = { ...row };
    for (const key of Object.keys(out)) {
        const v = out[key];
        if (typeof v !== 'string') continue;
        let m;
        if (key === 'data' && (m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) {
            out[key] = new Date(+m[1], +m[2] - 1, +m[3]);
        } else if (key === 'created_at' && (m = v.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/))) {
            out[key] = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
        } else if (['hora', 'horario_inicio', 'horario_fim'].includes(key) && /^\d{2}:\d{2}$/.test(v)) {
            out[key] = v + ':00';
        }
    }
    return out;
}

function cleanParam(p) {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
}

const pool = {
    async query(sql, params = []) {
        // Aspas duplas usadas como texto ("aluno") viram aspas simples ('aluno')
        const text = sql.replace(/"([^"]*)"/g, "'$1'");
        const args = params.map(cleanParam);
        const stmt = db.prepare(text);
        if (/^\s*(SELECT|WITH|PRAGMA)/i.test(text)) {
            return [stmt.all(...args).map(fixRow)];
        }
        const r = stmt.run(...args);
        return [{ insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) }];
    }
};

module.exports = pool;
