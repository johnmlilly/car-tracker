-- Services with no interval; they never become due.
INSERT INTO `services` (`name`, `keywords`, `kind`) VALUES
  ('New tires', '["new tire","tire replacement","tire installation","tire mounting","mount and balance"]', 'other'),
  ('Battery', '["battery","batteries"]', 'other'),
  ('Brake pads and rotors', '["brake pad","rotor","brake job"]', 'other'),
  ('Wiper blades', '["wiper"]', 'other'),
  ('Wheel alignment', '["alignment"]', 'other');
