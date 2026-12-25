-- Virginia state inspections matched Multi-point inspection because both say
-- "inspection". Its kind is 'scheduled' with no schedule item or Minder code, like the
-- other inspections, so it shows in history but never becomes due; the expiration date
-- is tracked in renewals.
INSERT INTO `services` (`name`, `keywords`) VALUES
  ('State inspection', '["state inspection","safety inspection"]');
--> statement-breakpoint
UPDATE `service_items`
SET `service_id` = (SELECT `id` FROM `services` WHERE `name` = 'State inspection')
WHERE `service_id` = (SELECT `id` FROM `services` WHERE `name` = 'Multi-point inspection')
  AND (
    instr(lower(`description`), 'state inspection') > 0
    OR instr(lower(`description`), 'safety inspection') > 0
  );
