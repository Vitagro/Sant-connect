-- Exclusivement pour la base PGlite éphémère des tests.
create role anon;
create role authenticated;
create role service_role;
create table users(id uuid primary key,is_active boolean,role text,username text);
insert into users
select gen_random_uuid(),true,role,username from (values
 ('super_admin','admin'),('medecin','doctor'),('medecin','other'),('patient','patient'),('patient','guest')
) as seed(role,username);
