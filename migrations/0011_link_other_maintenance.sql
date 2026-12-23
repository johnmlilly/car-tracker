-- Link past unmatched record lines to other-maintenance services when the match is
-- obvious. No review step follows, so anything ambiguous stays unmatched.
WITH matches AS (
  SELECT DISTINCT i.`id` AS item_id, s.`id` AS service_id, s.`kind` AS kind
  FROM `service_items` i
  JOIN `services` s
  JOIN json_each(s.`keywords`) k
  WHERE i.`service_id` IS NULL AND instr(lower(i.`description`), k.value) > 0
),
obvious AS (
  SELECT item_id, max(service_id) AS service_id
  FROM matches
  GROUP BY item_id
  HAVING count(*) = 1 AND max(kind) = 'other'
)
UPDATE `service_items`
SET `service_id` = (SELECT o.service_id FROM obvious o WHERE o.item_id = `service_items`.`id`)
WHERE `id` IN (SELECT item_id FROM obvious)
  AND NOT EXISTS (
    SELECT 1
    FROM json_each('["test","check","core","fee","disposal","clean","quote","declin","recommend"]') w
    WHERE instr(lower(`service_items`.`description`), w.value) > 0
  );
