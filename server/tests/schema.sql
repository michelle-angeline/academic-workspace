-- Table structure for the TEST database only (no data). It mirrors academic_workspace.
-- tests/globalSetup.js creates any missing table at the start of a test run, and the tests empty
-- the tables with DELETE between tests.
--
-- Tables are never dropped automatically: DROP TABLE crashed the XAMPP MariaDB 10.4 server.
-- If you change a table in the real database, make the same change here, then delete the
-- academic_workspace_test database once (e.g. in phpMyAdmin) so the next test run rebuilds it.

CREATE TABLE IF NOT EXISTS `user` (
  `user_id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `profile_photo` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `workspace` (
  `workspace_id` int(11) NOT NULL AUTO_INCREMENT,
  `workspace_name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `user_id` int(11) NOT NULL,
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`workspace_id`),
  KEY `fk_workspace_user` (`user_id`),
  CONSTRAINT `fk_workspace_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `task` (
  `task_id` int(11) NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `notes` text DEFAULT NULL,
  `deadline` datetime DEFAULT NULL,
  `priority` enum('Low','Medium','High') NOT NULL DEFAULT 'Medium',
  `status` enum('To Do','In Progress','Review','Done') NOT NULL DEFAULT 'To Do',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `workspace_id` int(11) NOT NULL,
  PRIMARY KEY (`task_id`),
  KEY `fk_task_workspace` (`workspace_id`),
  CONSTRAINT `fk_task_workspace` FOREIGN KEY (`workspace_id`) REFERENCES `workspace` (`workspace_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subtask` (
  `subtask_id` int(11) NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `status` enum('To Do','In Progress','Review','Done') NOT NULL DEFAULT 'To Do',
  `task_id` int(11) NOT NULL,
  PRIMARY KEY (`subtask_id`),
  KEY `fk_subtask_task` (`task_id`),
  CONSTRAINT `fk_subtask_task` FOREIGN KEY (`task_id`) REFERENCES `task` (`task_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `alert_settings` (
  `user_id` int(11) NOT NULL,
  `due_soon_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `due_soon_days` int(11) NOT NULL DEFAULT 3,
  `inactive_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `inactive_days` int(11) NOT NULL DEFAULT 7,
  `high_priority_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_alert_settings_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `alert` (
  `alert_id` int(11) NOT NULL AUTO_INCREMENT,
  `alert_type` varchar(50) NOT NULL,
  `alert_message` varchar(255) NOT NULL,
  `alert_time` datetime NOT NULL DEFAULT current_timestamp(),
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `task_id` int(11) NOT NULL,
  PRIMARY KEY (`alert_id`),
  KEY `fk_alert_task` (`task_id`),
  CONSTRAINT `fk_alert_task` FOREIGN KEY (`task_id`) REFERENCES `task` (`task_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reflection` (
  `reflection_id` int(11) NOT NULL AUTO_INCREMENT,
  `week_start` date NOT NULL,
  `reflection_text` text NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `user_id` int(11) NOT NULL,
  PRIMARY KEY (`reflection_id`),
  KEY `fk_reflection_user` (`user_id`),
  CONSTRAINT `fk_reflection_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
