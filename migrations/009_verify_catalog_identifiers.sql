UPDATE products SET model = 'LDA15260-5854BLK-PUS'
WHERE id = 'ceb-005' AND upc = '884116652854' AND model IS NULL;

UPDATE products SET upc = '195951374055'
WHERE id = 'ceb-053' AND model = 'MJEF4LS/A' AND (upc IS NULL OR upc = '');

UPDATE products SET upc = '195951374031'
WHERE id = 'ceb-054' AND model = 'MJED4LS/A' AND (upc IS NULL OR upc = '' OR upc = '19595137403');

UPDATE products SET upc = '197105796898'
WHERE id = 'ceb-422' AND model = 'G814FP-WS96' AND (upc IS NULL OR upc = '');

UPDATE products SET model = 'GAMING A16 5THP3US893SH'
WHERE id = 'ceb-657' AND upc = '810162145569' AND model = 'GAMING';

UPDATE products SET upc = '197105870406'
WHERE id = 'ceb-1301' AND model = 'PRIME-RTX5070-O12G' AND (upc IS NULL OR upc = '');
