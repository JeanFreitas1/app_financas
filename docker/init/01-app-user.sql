-- app_user: role do app. NOSUPERUSER + NOBYPASSRLS => submetido à RLS.
-- Dono do schema public => pode rodar migrations (DDL) nas próprias tabelas.
CREATE ROLE app_user WITH LOGIN PASSWORD 'app_dev_pw' NOSUPERUSER NOBYPASSRLS;
ALTER ROLE app_user CREATEDB;
GRANT ALL ON DATABASE financas TO app_user;
ALTER SCHEMA public OWNER TO app_user;
GRANT ALL ON SCHEMA public TO app_user;
