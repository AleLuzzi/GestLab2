ALTER TABLE `dipendenti`
  ADD COLUMN `pin_hash` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL;

ALTER TABLE `refresh_token`
  ADD COLUMN `ambito` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'utente',
  ADD COLUMN `dipendente_id` int DEFAULT NULL;
