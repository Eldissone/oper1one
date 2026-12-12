// backend/database/migrate.js
const db = require('../config/database');
const fs = require('fs').promises;
const path = require('path');

// ==================== CONSTANTES ====================
const MIGRATIONS_TABLE = 'schema_migrations';
const BATCH_SIZE = 100;
const LOG_PREFIX = {
  INFO: '📘',
  SUCCESS: '✅',
  ERROR: '❌',
  WARNING: '⚠️',
  CREATE: '🆕',
  UPDATE: '📝',
  INDEX: '🔍'
};

// ==================== GERENCIADOR DE MIGRAÇÕES ====================
class MigrationManager {
  constructor(db) {
    this.db = db;
    this.migrations = [];
    this.executedMigrations = new Set();
  }

  async initialize() {
    await this.ensureMigrationsTable();
    await this.loadExecutedMigrations();
    await this.loadMigrationFiles();
  }

  async ensureMigrationsTable() {
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        id SERIAL PRIMARY KEY,
        version VARCHAR(50) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        execution_time_ms INTEGER,
        batch INTEGER NOT NULL,
        checksum VARCHAR(64) NOT NULL,
        success BOOLEAN DEFAULT TRUE,
        rollback_version VARCHAR(50)
      )
    `);

    // Índices para performance
    await this.db.query(`
      CREATE INDEX IF NOT EXISTS idx_migrations_version 
      ON ${MIGRATIONS_TABLE}(version)
    `);
    
    await this.db.query(`
      CREATE INDEX IF NOT EXISTS idx_migrations_batch 
      ON ${MIGRATIONS_TABLE}(batch)
    `);
  }

  async loadExecutedMigrations() {
    const result = await this.db.query(
      `SELECT version, checksum FROM ${MIGRATIONS_TABLE} WHERE success = true ORDER BY version`
    );
    
    result.rows.forEach(row => {
      this.executedMigrations.add(`${row.version}:${row.checksum}`);
    });
  }

  hasExecutedVersion(version) {
    const prefix = `${version}:`;
    for (const key of this.executedMigrations) {
      if (String(key).startsWith(prefix)) return true;
    }
    return false;
  }

  countExecutedFileMigrations() {
    let count = 0;
    for (const migration of this.migrations) {
      const key = `${migration.version}:${migration.checksum}`;
      if (this.executedMigrations.has(key)) count += 1;
    }
    return count;
  }

  async loadMigrationFiles() {
    const migrationsDir = path.join(__dirname, 'migrations');
    
    try {
      await fs.access(migrationsDir);
    } catch (error) {
      // Criar diretório se não existir
      await fs.mkdir(migrationsDir, { recursive: true });
    }

    const files = await fs.readdir(migrationsDir);
    
    for (const file of files) {
      if (file.endsWith('.js') || file.endsWith('.sql')) {
        const migration = await this.parseMigrationFile(file, migrationsDir);
        this.migrations.push(migration);
      }
    }

    // Ordenar por versão
    this.migrations.sort((a, b) => a.version.localeCompare(b.version));
  }

  async parseMigrationFile(filename, dir) {
    const content = await fs.readFile(path.join(dir, filename), 'utf8');
    const [version, ...nameParts] = filename.split('_');
    const name = nameParts.join('_').replace(/\.(js|sql)$/, '');
    
    // Calcular checksum
    const crypto = require('crypto');
    const checksum = crypto
      .createHash('sha256')
      .update(content)
      .digest('hex')
      .substring(0, 64);

    return {
      version,
      name,
      filename,
      content,
      checksum,
      type: filename.endsWith('.sql') ? 'sql' : 'js'
    };
  }

  async runMigrations(options = { dryRun: false }) {
    const batch = await this.getNextBatchNumber();
    const results = [];

    for (const migration of this.migrations) {
      const migrationKey = `${migration.version}:${migration.checksum}`;
      
      if (this.executedMigrations.has(migrationKey)) {
        this.log(`Migration ${migration.version} já executada`, 'INFO');
        continue;
      }

      if (this.hasExecutedVersion(migration.version)) {
        // Migração com checksum diferente - precisa verificar
        const shouldRun = await this.handleChecksumMismatch(migration);
        if (!shouldRun) continue;
      }

      this.log(`Executando migration ${migration.version}: ${migration.name}`, 'CREATE');

      if (options.dryRun) {
        this.log(`[DRY RUN] Migration ${migration.version} seria executada`, 'WARNING');
        results.push({ ...migration, dryRun: true });
        continue;
      }

      const result = await this.executeMigration(migration, batch);
      results.push(result);
    }

    return results;
  }

  async executeMigration(migration, batch) {
    const startTime = Date.now();
    const client = await this.db.getClient();

    try {
      await client.query('BEGIN');

      // Executar migration
      if (migration.type === 'sql') {
        await client.query(migration.content);
      } else {
        const migrationFn = require(path.join(__dirname, 'migrations', migration.filename));
        await migrationFn(client);
      }

      // Registrar execução
      await client.query(
        `INSERT INTO ${MIGRATIONS_TABLE} 
         (version, name, description, execution_time_ms, batch, checksum)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          migration.version,
          migration.name,
          `Migração ${migration.version}`,
          Date.now() - startTime,
          batch,
          migration.checksum
        ]
      );

      await client.query('COMMIT');
      
      this.log(`Migration ${migration.version} concluída em ${Date.now() - startTime}ms`, 'SUCCESS');
      
      return {
        ...migration,
        success: true,
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      await client.query('ROLLBACK');
      
      this.log(`Erro na migration ${migration.version}: ${error.message}`, 'ERROR');
      
      // Registrar falha
      await this.db.query(
        `INSERT INTO ${MIGRATIONS_TABLE} 
         (version, name, description, execution_time_ms, batch, checksum, success)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          migration.version,
          migration.name,
          `Falha: ${error.message}`,
          Date.now() - startTime,
          batch,
          migration.checksum,
          false
        ]
      );

      throw error;

    } finally {
      client.release();
    }
  }

  async handleChecksumMismatch(migration) {
    const result = await this.db.query(
      `SELECT checksum FROM ${MIGRATIONS_TABLE} 
       WHERE version = $1 AND success = true 
       ORDER BY executed_at DESC LIMIT 1`,
      [migration.version]
    );

    if (result.rows.length > 0) {
      const oldChecksum = result.rows[0].checksum;
      
      this.log(
        `Migration ${migration.version} modificada (checksum: ${oldChecksum.substring(0,8)} → ${migration.checksum.substring(0,8)})`,
        'WARNING'
      );

      // Perguntar ao usuário (em ambiente interativo)
      if (process.stdout.isTTY) {
        const readline = require('readline').createInterface({
          input: process.stdin,
          output: process.stdout
        });

        return new Promise(resolve => {
          readline.question(
            'Deseja executar novamente? (s/N) ',
            answer => {
              readline.close();
              resolve(answer.toLowerCase() === 's');
            }
          );
        });
      }
    }

    return false;
  }

  async getNextBatchNumber() {
    const result = await this.db.query(
      `SELECT COALESCE(MAX(batch), 0) + 1 as next_batch FROM ${MIGRATIONS_TABLE}`
    );
    return result.rows[0].next_batch;
  }

  log(message, type = 'INFO') {
    const prefix = LOG_PREFIX[type] || '•';
  }
}

// ==================== GERENCIADOR DE SCHEMA ====================
class SchemaManager {
  constructor(db) {
    this.db = db;
    this.queries = [];
  }

  async tableExists(tableName) {
    const result = await this.db.query(
      `SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = $1
      )`,
      [tableName]
    );
    return result.rows[0].exists;
  }

  async columnExists(tableName, columnName) {
    const result = await this.db.query(
      `SELECT EXISTS (
        SELECT FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = $1 
        AND column_name = $2
      )`,
      [tableName, columnName]
    );
    return result.rows[0].exists;
  }

  async indexExists(indexName) {
    const result = await this.db.query(
      `SELECT EXISTS (
        SELECT FROM pg_indexes 
        WHERE schemaname = 'public' 
        AND indexname = $1
      )`,
      [indexName]
    );
    return result.rows[0].exists;
  }

  async constraintExists(tableName, constraintName) {
    const result = await this.db.query(
      `SELECT EXISTS (
        SELECT FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = $1
          AND constraint_name = $2
      )`,
      [tableName, constraintName]
    );
    return result.rows[0].exists;
  }

  addTable(tableName, definition, options = {}) {
    this.queries.push({
      type: 'table',
      name: tableName,
      definition: `CREATE TABLE ${options.ifNotExists ? 'IF NOT EXISTS' : ''} ${tableName} (${definition})`,
      dropDefinition: `DROP TABLE IF EXISTS ${tableName} CASCADE`
    });
    return this;
  }

  addColumn(tableName, columnName, definition, options = {}) {
    this.queries.push({
      type: 'column',
      name: `${tableName}.${columnName}`,
      definition: `ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS ${columnName} ${definition}`,
      rollback: `ALTER TABLE ${tableName} DROP COLUMN IF EXISTS ${columnName}`,
      checkExists: async () => this.columnExists(tableName, columnName)
    });
    return this;
  }

  addIndex(indexName, tableName, columns, options = {}) {
    const unique = options.unique ? 'UNIQUE' : '';
    const where = options.where ? `WHERE ${options.where}` : '';
    
    this.queries.push({
      type: 'index',
      name: indexName,
      definition: `CREATE ${unique} INDEX IF NOT EXISTS ${indexName} ON ${tableName} (${columns}) ${where}`,
      dropDefinition: `DROP INDEX IF EXISTS ${indexName}`,
      checkExists: async () => this.indexExists(indexName)
    });
    return this;
  }

  addConstraint(constraintName, tableName, definition) {
    this.queries.push({
      type: 'constraint',
      name: constraintName,
      definition: `ALTER TABLE ${tableName} ADD CONSTRAINT ${constraintName} ${definition}`,
      rollback: `ALTER TABLE ${tableName} DROP CONSTRAINT IF EXISTS ${constraintName}`,
      checkExists: async () => this.constraintExists(tableName, constraintName)
    });
    return this;
  }

  async execute(client, options = { dryRun: false }) {
    const results = [];

    for (const query of this.queries) {
      // Verificar se já existe (quando aplicável)
      if (query.checkExists) {
        const exists = await query.checkExists();
        if (exists) {
          continue;
        }
      }

      if (options.dryRun) {
        results.push({ ...query, dryRun: true });
        continue;
      }

      try {
        await client.query(query.definition);
        results.push({ ...query, success: true });
      } catch (error) {
        console.error(`${LOG_PREFIX.ERROR} Erro em ${query.name}:`, error.message);
        throw error;
      }
    }

    return results;
  }

  clear() {
    this.queries = [];
  }
}

// ==================== MIGRAÇÕES PRINCIPAIS ====================
async function runMainMigration(client) {
  const schema = new SchemaManager(client);

  // ===== TABELA USERS =====
  await schema
    .addTable('users', `
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'mentee',
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      phone VARCHAR(20),
      bio TEXT,
      avatar_url VARCHAR(500),
      last_login TIMESTAMP WITH TIME ZONE,
      email_verified BOOLEAN DEFAULT FALSE,
      plan VARCHAR(20) DEFAULT 'basic',
      progress INTEGER DEFAULT 0,
      streak INTEGER DEFAULT 0,
      expertise TEXT,
      username VARCHAR(50),
      is_public BOOLEAN DEFAULT FALSE,
      allow_indexing BOOLEAN DEFAULT TRUE,
      public_profile_views INTEGER DEFAULT 0,
      public_links JSONB,
      public_short_code VARCHAR(20),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    // Colunas adicionais (para compatibilidade)
    .addColumn('users', 'role', 'VARCHAR(20) NOT NULL DEFAULT \'mentee\'')
    .addColumn('users', 'status', 'VARCHAR(20) NOT NULL DEFAULT \'active\'')
    .addColumn('users', 'phone', 'VARCHAR(20)')
    .addColumn('users', 'bio', 'TEXT')
    .addColumn('users', 'avatar_url', 'VARCHAR(500)')
    .addColumn('users', 'last_login', 'TIMESTAMP WITH TIME ZONE')
    .addColumn('users', 'email_verified', 'BOOLEAN DEFAULT FALSE')
    .addColumn('users', 'updated_at', 'TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP')
    .addColumn('users', 'plan', 'VARCHAR(20) DEFAULT \'basic\'')
    .addColumn('users', 'progress', 'INTEGER DEFAULT 0')
    .addColumn('users', 'streak', 'INTEGER DEFAULT 0')
    .addColumn('users', 'expertise', 'TEXT')
    .addColumn('users', 'username', 'VARCHAR(50)')
    .addColumn('users', 'is_public', 'BOOLEAN DEFAULT FALSE')
    .addColumn('users', 'allow_indexing', 'BOOLEAN DEFAULT TRUE')
    .addColumn('users', 'public_profile_views', 'INTEGER DEFAULT 0')
    .addColumn('users', 'public_links', 'JSONB')
    .addColumn('users', 'public_short_code', 'VARCHAR(20)')
    
    // Índices users
    .addIndex('idx_users_email', 'users', 'email')
    .addIndex('idx_users_username_lower', 'users', 'LOWER(username)', { 
      unique: true, 
      where: 'username IS NOT NULL' 
    })
    .addIndex('idx_users_public_short_code_lower', 'users', 'LOWER(public_short_code)', { 
      unique: true, 
      where: 'public_short_code IS NOT NULL' 
    })
    .addIndex('idx_users_is_public', 'users', 'is_public')
    .addIndex('idx_users_role', 'users', 'role')
    .addIndex('idx_users_status', 'users', 'status')
    .addIndex('idx_users_role_status', 'users', 'role, status');

  // ===== TABELA PASSWORD RESET TOKENS =====
  await schema
    .addTable('password_reset_tokens', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(255) NOT NULL,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      used_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })

    .addIndex('idx_password_reset_tokens_token_hash', 'password_reset_tokens', 'token_hash', { unique: true })
    .addIndex('idx_password_reset_tokens_user_id', 'password_reset_tokens', 'user_id')
    .addIndex('idx_password_reset_tokens_expires_at', 'password_reset_tokens', 'expires_at');

  // ===== TABELA MENTOR PROFILES =====
  await schema
    .addTable('mentor_profiles', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      specialization VARCHAR(200) NOT NULL,
      company VARCHAR(200),
      sector VARCHAR(50),
      area VARCHAR(20),
      experience_years INTEGER NOT NULL DEFAULT 0,
      hourly_rate DECIMAL(10,2),
      bio TEXT,
      expertise_areas JSONB,
      availability JSONB,
      rating DECIMAL(3,2) DEFAULT 0.0,
      total_sessions INTEGER DEFAULT 0,
      is_verified BOOLEAN DEFAULT FALSE,
      verified_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id)
    `, { ifNotExists: true })
    
    .addColumn('mentor_profiles', 'company', 'VARCHAR(200)')
    .addColumn('mentor_profiles', 'sector', 'VARCHAR(50)')
    .addColumn('mentor_profiles', 'area', 'VARCHAR(20)')
    
    .addIndex('idx_mentor_profiles_user_id', 'mentor_profiles', 'user_id')
    .addIndex('idx_mentor_profiles_specialization', 'mentor_profiles', 'specialization')
    .addIndex('idx_mentor_profiles_verified', 'mentor_profiles', 'is_verified');

  // ===== TABELA MENTOR APPLICATIONS =====
  await schema
    .addTable('mentor_applications', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      specialization VARCHAR(200) NOT NULL,
      experience_years INTEGER DEFAULT 0,
      motivation TEXT NOT NULL,
      linkedin_url VARCHAR(500),
      portfolio_url VARCHAR(500),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMP WITH TIME ZONE,
      decision_note TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    .addIndex('idx_mentor_applications_user_id', 'mentor_applications', 'user_id')
    .addIndex('idx_mentor_applications_status', 'mentor_applications', 'status')
    .addIndex('idx_mentor_applications_created', 'mentor_applications', 'created_at DESC, id DESC');

  // ===== TABELA MENTORIAS =====
  await schema
    .addTable('mentorias', `
      id SERIAL PRIMARY KEY,
      titulo VARCHAR(200) NOT NULL,
      descricao TEXT,
      area VARCHAR(20),
      duracao INTEGER,
      preco DECIMAL(10,2),
      capa_url TEXT,
      disponivel BOOLEAN DEFAULT TRUE,
      mentor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      mentor_nome VARCHAR(200),
      mentor_role VARCHAR(50),
      vagas INTEGER,
      vagas_preenchidas INTEGER DEFAULT 0,
      status VARCHAR(20) DEFAULT 'ativa',
      data_criacao TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      data_atualizacao TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addColumn('mentorias', 'area', 'VARCHAR(20)')
    .addColumn('mentorias', 'duracao', 'INTEGER')
    .addColumn('mentorias', 'preco', 'DECIMAL(10,2)')
    .addColumn('mentorias', 'capa_url', 'TEXT')
    .addColumn('mentorias', 'disponivel', 'BOOLEAN DEFAULT TRUE')
    .addColumn('mentorias', 'mentor_id', 'INTEGER REFERENCES users(id) ON DELETE CASCADE')
    .addColumn('mentorias', 'mentor_nome', 'VARCHAR(200)')
    .addColumn('mentorias', 'mentor_role', 'VARCHAR(50)')
    .addColumn('mentorias', 'vagas', 'INTEGER')
    .addColumn('mentorias', 'vagas_preenchidas', 'INTEGER DEFAULT 0')
    .addColumn('mentorias', 'status', 'VARCHAR(20) DEFAULT \'ativa\'')
    .addColumn('mentorias', 'data_criacao', 'TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP')
    .addColumn('mentorias', 'data_atualizacao', 'TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP')
    
    .addIndex('idx_mentorias_mentor', 'mentorias', 'mentor_id')
    .addIndex('idx_mentorias_area', 'mentorias', 'area')
    .addIndex('idx_mentorias_disponivel', 'mentorias', 'disponivel');

  // ===== TABELA INSCRICOES =====
  await schema
    .addTable('inscricoes', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mentoria_id INTEGER NOT NULL REFERENCES mentorias(id) ON DELETE CASCADE,
      status VARCHAR(20) DEFAULT 'ativa',
      data_inscricao TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      data_cancelamento TIMESTAMP WITH TIME ZONE,
      data_conclusao TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_status_inscricoes CHECK (status IN ('ativa', 'cancelada', 'concluida'))
    `, { ifNotExists: true })
    
    .addIndex('idx_inscricoes_user', 'inscricoes', 'user_id')
    .addIndex('idx_inscricoes_mentoria', 'inscricoes', 'mentoria_id')
    .addIndex('idx_inscricoes_status', 'inscricoes', 'status');

  // ===== TABELA SESSOES =====
  await schema
    .addTable('sessoes', `
      id SERIAL PRIMARY KEY,
      mentoria_id INTEGER REFERENCES mentorias(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      mentor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      titulo VARCHAR(200),
      descricao TEXT,
      data_sessao DATE,
      hora TIME,
      duracao INTEGER,
      tipo VARCHAR(20) DEFAULT 'video',
      status VARCHAR(20) DEFAULT 'agendada',
      link_meet TEXT,
      local TEXT,
      data_conclusao TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })

    .addColumn('sessoes', 'mentoria_id', 'INTEGER REFERENCES mentorias(id) ON DELETE CASCADE')
    .addColumn('sessoes', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL')
    .addColumn('sessoes', 'mentor_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL')
    .addColumn('sessoes', 'titulo', 'VARCHAR(200)')
    .addColumn('sessoes', 'descricao', 'TEXT')
    .addColumn('sessoes', 'data_sessao', 'DATE')
    .addColumn('sessoes', 'hora', 'TIME')
    .addColumn('sessoes', 'duracao', 'INTEGER')
    .addColumn('sessoes', 'tipo', 'VARCHAR(20) DEFAULT \'video\'')
    .addColumn('sessoes', 'status', 'VARCHAR(20) DEFAULT \'agendada\'')
    .addColumn('sessoes', 'link_meet', 'TEXT')
    .addColumn('sessoes', 'local', 'TEXT')
    .addColumn('sessoes', 'data_conclusao', 'TIMESTAMP WITH TIME ZONE')
    .addColumn('sessoes', 'updated_at', 'TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP')
    
    .addIndex('idx_sessoes_mentoria', 'sessoes', 'mentoria_id')
    .addIndex('idx_sessoes_user', 'sessoes', 'user_id')
    .addIndex('idx_sessoes_mentor', 'sessoes', 'mentor_id')
    .addIndex('idx_sessoes_status', 'sessoes', 'status');

  // ===== TABELA SESSÃO PARTICIPANTES =====
  await schema
    .addTable('sessao_participantes', `
      id SERIAL PRIMARY KEY,
      sessao_id INTEGER NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      eh_mentor BOOLEAN DEFAULT FALSE,
      microfone_ativo BOOLEAN DEFAULT FALSE,
      camera_ativa BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (sessao_id, user_id)
    `, { ifNotExists: true });

  // ===== TABELA MATERIAIS =====
  await schema
    .addTable('materiais', `
      id SERIAL PRIMARY KEY,
      sessao_id INTEGER REFERENCES sessoes(id) ON DELETE CASCADE,
      mentoria_id INTEGER REFERENCES mentorias(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      titulo VARCHAR(200),
      descricao TEXT,
      tipo VARCHAR(50),
      url TEXT,
      tamanho VARCHAR(50),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true });

  // ===== TABELA MENSAGENS =====
  await schema
    .addTable('mensagens_sessao', `
      id SERIAL PRIMARY KEY,
      sessao_id INTEGER NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conteudo TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addIndex('idx_mensagens_sessao', 'mensagens_sessao', 'sessao_id');

  // ===== TABELA CHAT MESSAGES =====
  await schema
    .addTable('chat_messages', `
      id SERIAL PRIMARY KEY,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      read_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addIndex('idx_chat_messages_sender', 'chat_messages', 'sender_id')
    .addIndex('idx_chat_messages_receiver', 'chat_messages', 'receiver_id')
    .addIndex('idx_chat_messages_pair_created', 'chat_messages', 'sender_id, receiver_id, created_at');

  // ===== TABELA APONTAMENTOS =====
  await schema
    .addTable('apontamentos', `
      id SERIAL PRIMARY KEY,
      sessao_id INTEGER REFERENCES sessoes(id) ON DELETE CASCADE,
      mentoria_id INTEGER REFERENCES mentorias(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      titulo VARCHAR(200),
      conteudo TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addIndex('idx_apontamentos_sessao', 'apontamentos', 'sessao_id');

  // ===== TABELA FEED POSTS =====
  await schema
    .addTable('feed_posts', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      image_url TEXT,
      topic VARCHAR(50),
      post_type VARCHAR(20) DEFAULT 'text',
      meta JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addIndex('idx_feed_posts_created', 'feed_posts', 'created_at DESC, id DESC')
    .addIndex('idx_feed_posts_topic', 'feed_posts', 'topic')
    .addIndex('idx_feed_posts_user', 'feed_posts', 'user_id');

  // ===== TABELA FEED POST LIKES =====
  await schema
    .addTable('feed_post_likes', `
      id SERIAL PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (post_id, user_id)
    `, { ifNotExists: true })
    .addIndex('idx_feed_post_likes_post_id', 'feed_post_likes', 'post_id')
    .addIndex('idx_feed_post_likes_user_id', 'feed_post_likes', 'user_id');

  // ===== TABELA FEED POST SAVES =====
  await schema
    .addTable('feed_post_saves', `
      id SERIAL PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (post_id, user_id)
    `, { ifNotExists: true })
    .addIndex('idx_feed_post_saves_post_id', 'feed_post_saves', 'post_id')
    .addIndex('idx_feed_post_saves_user_id', 'feed_post_saves', 'user_id');

  // ===== TABELA FEED POST COMMENTS =====
  await schema
    .addTable('feed_post_comments', `
      id SERIAL PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES feed_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      comment TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    .addIndex('idx_feed_post_comments_post_created', 'feed_post_comments', 'post_id, created_at DESC, id DESC')
    .addIndex('idx_feed_post_comments_user_id', 'feed_post_comments', 'user_id');

  // ===== TABELA FIN CONVERSATIONS =====
  await schema
    .addTable('fin_conversations', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      mentor_id INTEGER REFERENCES mentor_profiles(id) ON DELETE SET NULL,
      session_id VARCHAR(100),
      context_type VARCHAR(50),
      user_message TEXT,
      ai_response TEXT,
      ai_model VARCHAR(100),
      tokens_used INTEGER DEFAULT 0,
      response_time_ms INTEGER DEFAULT 0,
      intent_detected VARCHAR(50),
      topic_category VARCHAR(50),
      sentiment_score DECIMAL(4,2),
      confidence_score DECIMAL(4,2),
      is_helpful BOOLEAN,
      user_feedback TEXT,
      was_escalated BOOLEAN DEFAULT FALSE,
      escalated_to_mentor_id INTEGER REFERENCES mentor_profiles(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    
    .addIndex('idx_fin_conversations_user', 'fin_conversations', 'user_id')
    .addIndex('idx_fin_conversations_created', 'fin_conversations', 'created_at');

  await schema
    .addTable('goals', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      company_id INTEGER,
      mentor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      type VARCHAR(50) NOT NULL,
      target_metric VARCHAR(255),
      baseline_value NUMERIC,
      target_value NUMERIC,
      status VARCHAR(50) DEFAULT 'active',
      deadline TIMESTAMPTZ,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_goal_type CHECK (type IN ('carreira', 'financeiro', 'operacional', 'estrategico')),
      CONSTRAINT check_goal_status CHECK (status IN ('active', 'paused', 'completed', 'failed'))
    `, { ifNotExists: true })
    .addIndex('idx_goals_user_id', 'goals', 'user_id')
    .addIndex('idx_goals_status', 'goals', 'status');

  await schema
    .addTable('goal_metrics', `
      id SERIAL PRIMARY KEY,
      goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      metric_name VARCHAR(100) NOT NULL,
      baseline_value NUMERIC,
      target_value NUMERIC NOT NULL,
      current_value NUMERIC,
      unit VARCHAR(50),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    .addIndex('idx_goal_metrics_goal_id', 'goal_metrics', 'goal_id');

  await schema
    .addTable('milestones', `
      id SERIAL PRIMARY KEY,
      goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      status VARCHAR(50) DEFAULT 'pending',
      due_date TIMESTAMPTZ,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_milestone_status CHECK (status IN ('pending', 'in_progress', 'completed'))
    `, { ifNotExists: true })
    .addIndex('idx_milestones_goal_id', 'milestones', 'goal_id');

  await schema
    .addTable('tasks', `
      id SERIAL PRIMARY KEY,
      milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
      assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title VARCHAR(255) NOT NULL,
      status VARCHAR(50) DEFAULT 'pending',
      due_date TIMESTAMPTZ,
      completion_percentage NUMERIC(5, 2) DEFAULT 0.00,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_task_status CHECK (status IN ('pending', 'in_progress', 'completed', 'blocked'))
    `, { ifNotExists: true })
    .addIndex('idx_tasks_milestone_id', 'tasks', 'milestone_id')
    .addIndex('idx_tasks_assigned_to', 'tasks', 'assigned_to');

  await schema
    .addTable('goal_progress_logs', `
      id SERIAL PRIMARY KEY,
      goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      user_id INTEGER REFERENCES users(id),
      log_type VARCHAR(50) NOT NULL,
      description TEXT NOT NULL,
      previous_value VARCHAR(255),
      new_value VARCHAR(255),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_log_type CHECK (log_type IN ('check_in', 'metric_update', 'status_change', 'comment'))
    `, { ifNotExists: true })
    .addIndex('idx_goal_progress_logs_goal_id', 'goal_progress_logs', 'goal_id');

  // ===== OPER1ONE CRM: empresas, projectos, agentes, execução e resultados =====
  await schema
    .addTable('op_companies', `
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(200) NOT NULL,
      sector VARCHAR(80) NOT NULL DEFAULT 'agronegocio',
      size VARCHAR(40),
      location VARCHAR(200),
      description TEXT,
      contact_name VARCHAR(150),
      contact_email VARCHAR(255),
      contact_phone VARCHAR(40),
      relationship_stage VARCHAR(30) NOT NULL DEFAULT 'lead',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_company_stage CHECK (relationship_stage IN ('lead', 'diagnostico', 'cliente', 'parceiro', 'inactivo'))
    `, { ifNotExists: true })
    .addIndex('idx_op_companies_owner', 'op_companies', 'owner_id');

  await schema
    .addTable('op_projects', `
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id INTEGER REFERENCES op_companies(id) ON DELETE SET NULL,
      kind VARCHAR(20) NOT NULL,
      title VARCHAR(200) NOT NULL,
      sector VARCHAR(80) NOT NULL DEFAULT 'agronegocio',
      stage VARCHAR(20) NOT NULL DEFAULT 'diagnosticar',
      status VARCHAR(20) NOT NULL DEFAULT 'activo',
      intake JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_project_kind CHECK (kind IN ('ideia', 'empresa')),
      CONSTRAINT check_op_project_stage CHECK (stage IN ('diagnosticar', 'estruturar', 'construir', 'testar', 'medir', 'escalar')),
      CONSTRAINT check_op_project_status CHECK (status IN ('activo', 'pausado', 'concluido', 'arquivado'))
    `, { ifNotExists: true })
    .addIndex('idx_op_projects_owner', 'op_projects', 'owner_id')
    .addIndex('idx_op_projects_company', 'op_projects', 'company_id');

  await schema
    .addTable('op_agent_runs', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      agent VARCHAR(30) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'running',
      instructions TEXT,
      output JSONB,
      model VARCHAR(80),
      error TEXT,
      requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_notes TEXT,
      reviewed_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP WITH TIME ZONE,
      CONSTRAINT check_op_run_status CHECK (status IN ('running', 'awaiting_review', 'approved', 'rejected', 'superseded', 'failed'))
    `, { ifNotExists: true })
    .addIndex('idx_op_agent_runs_project', 'op_agent_runs', 'project_id, agent')
    .addIndex('idx_op_agent_runs_requested', 'op_agent_runs', 'requested_by, created_at');

  await schema
    .addTable('op_tasks', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      owner_type VARCHAR(20) NOT NULL DEFAULT 'humano',
      assignee VARCHAR(150),
      status VARCHAR(20) NOT NULL DEFAULT 'a_fazer',
      approval_status VARCHAR(20) NOT NULL DEFAULT 'nao_requer',
      estimated_cost NUMERIC(14, 2),
      actual_cost NUMERIC(14, 2),
      due_date DATE,
      source_run_id INTEGER REFERENCES op_agent_runs(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_task_owner_type CHECK (owner_type IN ('humano', 'agente', 'especialista')),
      CONSTRAINT check_op_task_status CHECK (status IN ('a_fazer', 'em_curso', 'bloqueada', 'concluida')),
      CONSTRAINT check_op_task_approval CHECK (approval_status IN ('nao_requer', 'pendente', 'aprovada', 'rejeitada'))
    `, { ifNotExists: true })
    .addIndex('idx_op_tasks_project', 'op_tasks', 'project_id');

  await schema
    .addTable('op_metrics', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      name VARCHAR(150) NOT NULL,
      unit VARCHAR(40),
      baseline NUMERIC,
      target NUMERIC,
      current NUMERIC,
      direction VARCHAR(10) NOT NULL DEFAULT 'aumentar',
      source_run_id INTEGER REFERENCES op_agent_runs(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_metric_direction CHECK (direction IN ('aumentar', 'reduzir'))
    `, { ifNotExists: true })
    .addIndex('idx_op_metrics_project', 'op_metrics', 'project_id');

  // Histórico de decisões, aprovações e resultados (memória operacional do projecto)
  await schema
    .addTable('op_events', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      type VARCHAR(40) NOT NULL,
      summary TEXT NOT NULL,
      data JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    .addIndex('idx_op_events_project', 'op_events', 'project_id, created_at');

  // Documentos, fotos e áudio: guardamos apenas o texto extraído (o ficheiro é descartado).
  await schema
    .addTable('op_documents', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      kind VARCHAR(20) NOT NULL,
      filename VARCHAR(255) NOT NULL,
      mime VARCHAR(100),
      size_bytes INTEGER,
      extracted_text TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_document_kind CHECK (kind IN ('documento', 'imagem', 'voz', 'texto'))
    `, { ifNotExists: true })
    .addIndex('idx_op_documents_project', 'op_documents', 'project_id');

  // Pedidos de apoio à Rede FINEV (mentores e especialistas).
  await schema
    .addTable('op_expert_requests', `
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES op_projects(id) ON DELETE CASCADE,
      task_id INTEGER REFERENCES op_tasks(id) ON DELETE SET NULL,
      mentor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      topic VARCHAR(200) NOT NULL,
      message TEXT NOT NULL,
      share_summary BOOLEAN NOT NULL DEFAULT FALSE,
      status VARCHAR(20) NOT NULL DEFAULT 'pendente',
      response TEXT,
      responded_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT check_op_expert_status CHECK (status IN ('pendente', 'aceite', 'recusado', 'concluido', 'cancelado'))
    `, { ifNotExists: true })
    .addIndex('idx_op_expert_requests_project', 'op_expert_requests', 'project_id')
    .addIndex('idx_op_expert_requests_mentor', 'op_expert_requests', 'mentor_id, status');

  // Cada chamada a um modelo de IA (agentes, extracção de documentos, transcrição) para o limite diário.
  await schema
    .addTable('op_ai_usage', `
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES op_projects(id) ON DELETE SET NULL,
      kind VARCHAR(40) NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    `, { ifNotExists: true })
    .addIndex('idx_op_ai_usage_user', 'op_ai_usage', 'user_id, created_at');

  // Acompanhamento do piloto (validação comercial).
  await schema
    .addColumn('op_projects', 'pilot', 'BOOLEAN NOT NULL DEFAULT FALSE')
    .addColumn('op_projects', 'willingness_to_pay', "VARCHAR(10) CHECK (willingness_to_pay IN ('sim', 'talvez', 'nao'))")
    .addColumn('op_projects', 'wtp_amount', 'NUMERIC(14, 2)')
    .addColumn('op_projects', 'pilot_notes', 'TEXT');

  // Adicionar constraint para context_type após criar a tabela
  const contextTypes = [
    'user_query', 'mentor_query', 'general', 
    'pre_session', 'post_session', 'package_material_qa', 'error'
  ];
  
  const constraintDef = `CHECK (context_type IN (${contextTypes.map(t => `'${t}'`).join(', ')}))`;
  
  await schema.addConstraint(
    'fin_conversations_context_type_check',
    'fin_conversations',
    constraintDef
  );

   // Executar todas as queries
  await schema.execute(client);

  // Índice único parcial para inscrições ativas
  await client.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_inscricao_ativa
    ON inscricoes(user_id, mentoria_id)
    WHERE status = 'ativa'
  `);

 
}

// ==================== SEED DATA ====================
async function seedData(client) {
  const migrationManager = new MigrationManager(client);
  
  // Verificar se já existem seeds executados
  const seedsExecuted = await client.query(
    `SELECT COUNT(*) FROM ${MIGRATIONS_TABLE} WHERE name LIKE 'seed_%' AND success = true`
  );

  if (seedsExecuted.rows[0].count > 0) {
    migrationManager.log('Seed data já foi carregado anteriormente', 'INFO');
    return;
  }

  migrationManager.log('Carregando dados iniciais...', 'CREATE');

  // Criar admin se variáveis de ambiente estiverem definidas
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (adminEmail && adminPassword) {
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(adminPassword, 12);

    await client.query(
      `INSERT INTO users (first_name, last_name, email, password_hash, role, email_verified) 
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE 
       SET role = $5, updated_at = CURRENT_TIMESTAMP`,
      ['Admin', 'FIN', adminEmail, hashedPassword, 'admin', true]
    );
    
    migrationManager.log('Usuário admin configurado', 'SUCCESS');
  }

  // Atualizar roles de usuários existentes
  await client.query(
    `UPDATE users SET role = $1 WHERE role IS NULL`,
    ['mentee']
  );

  // Registrar seed como migração
  const crypto = require('crypto');
  const checksum = crypto
    .createHash('sha256')
    .update('seed_data_v1')
    .digest('hex')
    .substring(0, 64);

  await client.query(
    `INSERT INTO ${MIGRATIONS_TABLE} 
     (version, name, description, execution_time_ms, batch, checksum)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (version) DO NOTHING`,
    ['20240101000000', 'seed_initial_data', 'Dados iniciais da aplicação', 0, 1, checksum]
  );
}

// ==================== FUNÇÃO PRINCIPAL ====================
async function runMigrations(options = { dryRun: false }) {
  const migrationManager = new MigrationManager(db);
  
  try {

    await migrationManager.initialize();

    // Executar migrações arquivadas
    const migrationResults = await migrationManager.runMigrations(options);

    // Se não for dry run, executar migração principal
    if (!options.dryRun) {
      const client = await db.getClient();
      
      try {
        await client.query('BEGIN');

        // Executar migração principal
        await runMainMigration(client);
        
        // Carregar dados iniciais
        await seedData(client);

        await client.query('COMMIT');
        

        // Estatísticas
        const stats = await client.query(`
          SELECT COUNT(*) as total_tables 
          FROM information_schema.tables 
          WHERE table_schema = 'public'
        `);
        
        
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }

    // Resumo
    const executedFileMigrations = migrationManager.countExecutedFileMigrations();
    const pendingFileMigrations = Math.max(0, migrationManager.migrations.length - executedFileMigrations);

    if (options.dryRun) {
      console.log(`\n${LOG_PREFIX.WARNING} Modo DRY RUN - nenhuma alteração foi persistida`);
    }

  } catch (error) {
    console.error(`\n${LOG_PREFIX.ERROR} Erro fatal nas migrações:`, error);
    throw error;
  }
}

// ==================== CLI ====================
if (require.main === module) {
  const args = process.argv.slice(2);
  const options = {
    dryRun: args.includes('--dry-run') || args.includes('-d')
  };

  runMigrations(options)
    .then(() => {
      process.exit(0);
    })
    .catch(error => {
      console.error('\n💥 Falha no processo:', error);
      process.exit(1);
    });
}

module.exports = runMigrations;
