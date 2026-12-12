-- Migration: create users table (baseline)
-- Use backend/database/migrate.js for the full schema.

CREATE TABLE IF NOT EXISTS users (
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
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);
