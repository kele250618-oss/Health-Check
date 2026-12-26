-- 菜品档案补充「每份营养成分表」：能量、蛋白质、脂肪、碳水化合物、钠；未维护时保持 NULL，不猜测数值。
ALTER TABLE dishes
    ADD COLUMN serving_size_g INT NULL COMMENT '每份参考重量（克）' AFTER cross_contact,
    ADD COLUMN energy_kcal DECIMAL(6, 1) NULL COMMENT '每份能量（千卡）' AFTER serving_size_g,
    ADD COLUMN protein_g DECIMAL(5, 1) NULL COMMENT '每份蛋白质（克）' AFTER energy_kcal,
    ADD COLUMN fat_g DECIMAL(5, 1) NULL COMMENT '每份脂肪（克）' AFTER protein_g,
    ADD COLUMN carb_g DECIMAL(5, 1) NULL COMMENT '每份碳水化合物（克）' AFTER fat_g,
    ADD COLUMN sodium_mg DECIMAL(6, 1) NULL COMMENT '每份钠（毫克）' AFTER carb_g;

ALTER TABLE dishes
    ADD CONSTRAINT chk_dishes_serving_size CHECK (serving_size_g IS NULL OR (serving_size_g >= 0 AND serving_size_g <= 2000)),
    ADD CONSTRAINT chk_dishes_energy CHECK (energy_kcal IS NULL OR energy_kcal >= 0),
    ADD CONSTRAINT chk_dishes_protein CHECK (protein_g IS NULL OR protein_g >= 0),
    ADD CONSTRAINT chk_dishes_fat CHECK (fat_g IS NULL OR fat_g >= 0),
    ADD CONSTRAINT chk_dishes_carb CHECK (carb_g IS NULL OR carb_g >= 0),
    ADD CONSTRAINT chk_dishes_sodium CHECK (sodium_mg IS NULL OR sodium_mg >= 0);

-- 演示菜品按「食堂常规一份」补充营养成分（演示值，与 NutritionEstimator 本地成分表的蛋白质/脂肪口径一致）；
-- D_MYSTERY（档口时令小炒）过敏原与配料信息不完整，营养成分同样保持未维护（NULL）。
UPDATE dishes SET serving_size_g = 200, energy_kcal = 232.0, protein_g = 5.2, fat_g = 0.6, carb_g = 51.8, sodium_mg = 2.0 WHERE code = 'D_RICE';
UPDATE dishes SET serving_size_g = 100, energy_kcal = 223.0, protein_g = 7.0, fat_g = 1.1, carb_g = 47.0, sodium_mg = 165.0 WHERE code = 'D_BUN';
UPDATE dishes SET serving_size_g = 200, energy_kcal = 172.0, protein_g = 3.2, fat_g = 0.4, carb_g = 40.0, sodium_mg = 56.0 WHERE code = 'D_SWEET_POTATO';
UPDATE dishes SET serving_size_g = 200, energy_kcal = 97.0, protein_g = 2.4, fat_g = 6.5, carb_g = 5.0, sodium_mg = 420.0 WHERE code = 'D_GREENS';
UPDATE dishes SET serving_size_g = 200, energy_kcal = 90.0, protein_g = 2.2, fat_g = 6.0, carb_g = 8.0, sodium_mg = 430.0 WHERE code = 'D_CABBAGE';
UPDATE dishes SET serving_size_g = 250, energy_kcal = 178.0, protein_g = 11.5, fat_g = 10.0, carb_g = 9.0, sodium_mg = 520.0 WHERE code = 'D_TOMATO_EGG';
UPDATE dishes SET serving_size_g = 55, energy_kcal = 78.0, protein_g = 6.5, fat_g = 5.0, carb_g = 1.2, sodium_mg = 320.0 WHERE code = 'D_EGG';
UPDATE dishes SET serving_size_g = 150, energy_kcal = 160.0, protein_g = 12.0, fat_g = 8.5, carb_g = 5.5, sodium_mg = 470.0 WHERE code = 'D_TOFU';
UPDATE dishes SET serving_size_g = 150, energy_kcal = 190.0, protein_g = 31.0, fat_g = 3.5, carb_g = 1.0, sodium_mg = 350.0 WHERE code = 'D_CHICKEN';
UPDATE dishes SET serving_size_g = 180, energy_kcal = 150.0, protein_g = 26.0, fat_g = 3.0, carb_g = 1.5, sodium_mg = 380.0 WHERE code = 'D_FISH';
UPDATE dishes SET serving_size_g = 400, energy_kcal = 520.0, protein_g = 24.0, fat_g = 10.0, carb_g = 80.0, sodium_mg = 1150.0 WHERE code = 'D_BEEF_NOODLE';
UPDATE dishes SET serving_size_g = 250, energy_kcal = 45.0, protein_g = 4.0, fat_g = 2.0, carb_g = 2.0, sodium_mg = 460.0 WHERE code = 'D_SEAWEED_SOUP';
UPDATE dishes SET serving_size_g = 300, energy_kcal = 93.0, protein_g = 6.0, fat_g = 3.0, carb_g = 6.0, sodium_mg = 12.0 WHERE code = 'D_SOY_MILK';
UPDATE dishes SET serving_size_g = 350, energy_kcal = 560.0, protein_g = 22.0, fat_g = 18.0, carb_g = 70.0, sodium_mg = 1380.0 WHERE code = 'D_PEANUT_NOODLE';
UPDATE dishes SET serving_size_g = 150, energy_kcal = 60.0, protein_g = 1.5, fat_g = 3.0, carb_g = 4.0, sodium_mg = 450.0 WHERE code = 'D_CUCUMBER';