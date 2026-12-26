-- 通用食物营养库（不绑定食堂菜品）：后台维护 + 管理员调用大模型检索入库，学生 / 未来普通市民用户的营养参考统一从这里取数。
-- 每 100 克营养值为标准营养成分表口径，常见份量以 JSON 保存（如 [{"label":"碗","grams":450}]）。
CREATE TABLE food_library (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    aliases VARCHAR(300) NULL,
    category VARCHAR(20) NOT NULL,
    energy_kcal_100g DECIMAL(6, 2) NOT NULL,
    protein_g_100g DECIMAL(5, 2) NOT NULL,
    fat_g_100g DECIMAL(5, 2) NOT NULL,
    carb_g_100g DECIMAL(5, 2) NOT NULL,
    sodium_mg_100g DECIMAL(7, 2) NULL,
    default_serving_g INT NOT NULL,
    serving_label VARCHAR(30) NULL,
    servings_json VARCHAR(600) NULL,
    allergens VARCHAR(200) NULL,
    allergen_info_complete TINYINT(1) NOT NULL DEFAULT 1,
    source VARCHAR(16) NOT NULL DEFAULT 'ADMIN',
    model_name VARCHAR(80) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    lock_version INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uk_food_library_name (name),
    CONSTRAINT chk_fl_category CHECK (category IN ('STAPLE', 'PROTEIN', 'VEGETABLE', 'FRUIT', 'DAIRY', 'DRINK', 'SNACK', 'MIXED', 'OTHER')),
    CONSTRAINT chk_fl_source CHECK (source IN ('SEED', 'ADMIN', 'LLM')),
    CONSTRAINT chk_fl_energy CHECK (energy_kcal_100g >= 0 AND energy_kcal_100g <= 900),
    CONSTRAINT chk_fl_protein CHECK (protein_g_100g >= 0 AND protein_g_100g <= 100),
    CONSTRAINT chk_fl_fat CHECK (fat_g_100g >= 0 AND fat_g_100g <= 100),
    CONSTRAINT chk_fl_carb CHECK (carb_g_100g >= 0 AND carb_g_100g <= 100),
    CONSTRAINT chk_fl_sodium CHECK (sodium_mg_100g IS NULL OR (sodium_mg_100g >= 0 AND sodium_mg_100g <= 20000)),
    CONSTRAINT chk_fl_serving CHECK (default_serving_g >= 1 AND default_serving_g <= 2000)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- 1) 由已维护营养成分的菜品按「每份 → 每 100 克」换算入食物营养库（后台可继续编辑，学生食堂选餐仍走菜品档案）
INSERT INTO food_library(name, aliases, category, energy_kcal_100g, protein_g_100g, fat_g_100g, carb_g_100g,
                         sodium_mg_100g, default_serving_g, serving_label, servings_json, allergens,
                         allergen_info_complete, source, enabled, lock_version, created_at, updated_at)
SELECT d.name,
       NULL,
       CASE d.food_group
           WHEN 'STAPLE' THEN 'STAPLE'
           WHEN 'PROTEIN' THEN 'PROTEIN'
           WHEN 'VEGETABLE' THEN 'VEGETABLE'
           WHEN 'MIXED' THEN 'MIXED'
           ELSE 'OTHER' END,
       ROUND(d.energy_kcal / d.serving_size_g * 100, 2),
       ROUND(d.protein_g / d.serving_size_g * 100, 2),
       ROUND(d.fat_g / d.serving_size_g * 100, 2),
       ROUND(d.carb_g / d.serving_size_g * 100, 2),
       ROUND(d.sodium_mg / d.serving_size_g * 100, 2),
       d.serving_size_g,
       '食堂常规一份',
       JSON_ARRAY(JSON_OBJECT('label', '份', 'grams', d.serving_size_g)),
       COALESCE(NULLIF(d.allergens, ''), 'NONE'),
       d.allergen_info_complete,
       'SEED', 1, 0, NOW(), NOW()
FROM dishes d
WHERE d.serving_size_g IS NOT NULL AND d.serving_size_g > 0 AND d.energy_kcal IS NOT NULL;

UPDATE food_library SET aliases = '白米饭,大米饭,白饭' WHERE name = '米饭';
UPDATE food_library SET aliases = '馒头,白馒头,馍' WHERE name = '馒头';
UPDATE food_library SET aliases = '红薯,地瓜,番薯,烤红薯' WHERE name = '蒸红薯';
UPDATE food_library SET aliases = '青菜,炒青菜,小白菜,油菜' WHERE name = '清炒青菜';
UPDATE food_library SET aliases = '包菜,卷心菜,圆白菜,炒包菜' WHERE name = '手撕包菜';
UPDATE food_library SET aliases = '西红柿炒蛋,西红柿炒鸡蛋,番茄炒鸡蛋' WHERE name = '番茄炒蛋';
UPDATE food_library SET aliases = '水煮蛋,白煮蛋,茶叶蛋,卤鸡蛋' WHERE name = '卤蛋';
UPDATE food_library SET aliases = '豆腐,煎豆腐,老豆腐' WHERE name = '香煎豆腐';
UPDATE food_library SET aliases = '煎鸡胸肉,鸡胸,鸡胸脯肉' WHERE name = '香煎鸡胸肉';
UPDATE food_library SET aliases = '鱼块,鱼肉,蒸鱼' WHERE name = '清蒸鱼块';
UPDATE food_library SET aliases = '拉面,牛肉拉面,兰州拉面,牛肉汤面' WHERE name = '牛肉面';
UPDATE food_library SET aliases = '拌面,麻酱面,担担拌面' WHERE name = '担担面';
UPDATE food_library SET aliases = '紫菜汤,蛋花汤' WHERE name = '紫菜蛋花汤';
UPDATE food_library SET aliases = '豆浆,现磨豆浆' WHERE name = '无糖豆浆';
UPDATE food_library SET aliases = '青瓜,黄瓜' WHERE name = '凉拌黄瓜';

-- 2) 常见校外 / 日常食物（演示数据，管理员可修改或通过大模型检索继续扩充）
INSERT INTO food_library(name, aliases, category, energy_kcal_100g, protein_g_100g, fat_g_100g, carb_g_100g,
                         sodium_mg_100g, default_serving_g, serving_label, servings_json, allergens,
                         allergen_info_complete, source, enabled, lock_version, created_at, updated_at) VALUES
('鸡胸肉', '鸡胸,鸡胸脯肉,煎鸡胸肉', 'PROTEIN', 126.67, 20.67, 2.33, 0.67, 233.33, 150, '一份',
 '[{"label":"份","grams":150},{"label":"块","grams":150}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('瘦牛肉', '牛肉,牛里脊,牛腱子', 'PROTEIN', 106.00, 20.20, 2.30, 1.20, 53.60, 100, '一份',
 '[{"label":"份","grams":100}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('瘦猪肉', '猪肉,猪里脊,瘦肉', 'PROTEIN', 143.00, 20.30, 6.20, 1.50, 57.50, 100, '一份',
 '[{"label":"份","grams":100}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('红烧肉', '五花肉,红烧五花肉', 'MIXED', 478.00, 9.00, 45.00, 5.00, 620.00, 100, '一份',
 '[{"label":"份","grams":100},{"label":"块","grams":30}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('水煮蛋', '鸡蛋,白煮蛋,煮鸡蛋,蛋', 'PROTEIN', 144.00, 13.30, 8.80, 2.80, 131.00, 50, '一个',
 '[{"label":"个","grams":50}]', 'EGG', 1, 'SEED', 1, 0, NOW(), NOW()),
('煎蛋', '荷包蛋,煎鸡蛋', 'PROTEIN', 196.00, 13.60, 14.80, 0.80, 207.00, 60, '一个',
 '[{"label":"个","grams":60}]', 'EGG', 1, 'SEED', 1, 0, NOW(), NOW()),
('全脂牛奶', '牛奶,纯牛奶,鲜奶', 'DAIRY', 65.00, 3.30, 3.60, 4.90, 44.00, 250, '一杯',
 '[{"label":"杯","grams":250},{"label":"盒","grams":250}]', 'MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('酸奶', '原味酸奶,酸牛奶', 'DAIRY', 72.00, 2.50, 2.70, 9.30, 39.00, 150, '一杯',
 '[{"label":"杯","grams":150},{"label":"盒","grams":150}]', 'MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('苹果', '红富士,青苹果', 'FRUIT', 53.00, 0.40, 0.20, 13.70, 1.60, 200, '一个',
 '[{"label":"个","grams":200}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('香蕉', '蕉,香蕉一根', 'FRUIT', 93.00, 1.40, 0.20, 22.00, 0.80, 100, '一根',
 '[{"label":"根","grams":100},{"label":"个","grams":100}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('橙子', '橘子,桔子,脐橙', 'FRUIT', 48.00, 0.80, 0.20, 11.10, 1.20, 150, '一个',
 '[{"label":"个","grams":150}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('梨', '雪梨,鸭梨,香梨', 'FRUIT', 51.00, 0.40, 0.20, 13.30, 2.10, 200, '一个',
 '[{"label":"个","grams":200}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('全麦面包', '全麦吐司,全麦面包片', 'STAPLE', 246.00, 9.00, 3.30, 45.00, 450.00, 50, '两片',
 '[{"label":"片","grams":25},{"label":"袋","grams":400}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('白面包', '吐司,面包,白吐司', 'STAPLE', 265.00, 8.30, 3.50, 49.50, 480.00, 50, '两片',
 '[{"label":"片","grams":25},{"label":"个","grams":50}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('牛肉拉面', '兰州拉面,拉面,牛肉汤面', 'MIXED', 132.00, 6.00, 3.70, 18.00, 480.00, 450, '一碗',
 '[{"label":"碗","grams":450},{"label":"小碗","grams":300},{"label":"大碗","grams":600}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('煎饼果子', '煎饼,杂粮煎饼', 'MIXED', 225.00, 7.50, 9.50, 27.00, 480.00, 250, '一套',
 '[{"label":"套","grams":250},{"label":"个","grams":250}]', 'GLUTEN,EGG', 1, 'SEED', 1, 0, NOW(), NOW()),
('油条', '炸油条,油条一根', 'STAPLE', 388.00, 6.90, 17.60, 51.00, 585.00, 70, '一根',
 '[{"label":"根","grams":70}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('肉包子', '包子,鲜肉包,大肉包', 'STAPLE', 227.00, 8.50, 8.00, 30.00, 420.00, 100, '一个',
 '[{"label":"个","grams":100},{"label":"笼","grams":600}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('猪肉白菜饺子', '饺子,水饺,猪肉饺子', 'STAPLE', 218.00, 9.00, 9.50, 24.00, 450.00, 250, '一份',
 '[{"label":"份","grams":250},{"label":"个","grams":20},{"label":"碗","grams":250}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('大米粥', '白粥,粥,稀饭', 'STAPLE', 46.00, 1.10, 0.20, 9.90, 2.00, 300, '一碗',
 '[{"label":"碗","grams":300}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('方便面', '泡面,方便面一包', 'MIXED', 472.00, 9.50, 21.00, 60.00, 1950.00, 110, '一包',
 '[{"label":"包","grams":110},{"label":"桶","grams":110},{"label":"碗","grams":110}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('汉堡', '汉堡包,牛肉汉堡,鸡腿堡', 'MIXED', 275.00, 13.00, 12.00, 30.00, 520.00, 200, '一个',
 '[{"label":"个","grams":200}]', 'GLUTEN,EGG,MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('薯条', '炸薯条,薯条一份', 'SNACK', 312.00, 3.40, 15.00, 41.00, 210.00, 100, '一份',
 '[{"label":"份","grams":100},{"label":"包","grams":100}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('炸鸡', '炸鸡块,炸鸡腿,鸡米花', 'MIXED', 279.00, 20.00, 18.00, 10.00, 650.00, 150, '一份',
 '[{"label":"份","grams":150},{"label":"块","grams":50}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('披萨', '比萨,披萨一块', 'MIXED', 268.00, 11.00, 10.50, 32.00, 600.00, 150, '一块',
 '[{"label":"块","grams":150},{"label":"个","grams":600}]', 'GLUTEN,MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('珍珠奶茶', '奶茶,珍珠奶茶一杯', 'DRINK', 85.00, 0.80, 3.00, 13.50, 25.00, 500, '一杯',
 '[{"label":"杯","grams":500}]', 'MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('可乐', '汽水,碳酸饮料,肥宅快乐水', 'DRINK', 43.00, 0.00, 0.00, 10.60, 4.00, 330, '一罐',
 '[{"label":"罐","grams":330},{"label":"瓶","grams":500},{"label":"杯","grams":330}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('美式咖啡', '黑咖啡,咖啡', 'DRINK', 2.00, 0.10, 0.00, 0.30, 3.00, 350, '一杯',
 '[{"label":"杯","grams":350}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('拿铁咖啡', '拿铁,咖啡拿铁', 'DRINK', 45.00, 2.40, 2.30, 3.60, 35.00, 350, '一杯',
 '[{"label":"杯","grams":350}]', 'MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('蔬菜沙拉', '沙拉,轻食沙拉,水果沙拉', 'VEGETABLE', 60.00, 1.80, 3.50, 5.50, 180.00, 200, '一份',
 '[{"label":"份","grams":200},{"label":"碗","grams":200}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('清汤米线', '米线,米粉,过桥米线', 'MIXED', 105.00, 3.50, 2.00, 18.00, 380.00, 400, '一碗',
 '[{"label":"碗","grams":400}]', 'NONE', 1, 'SEED', 1, 0, NOW(), NOW()),
('鸡蛋灌饼', '灌饼,鸡蛋饼', 'MIXED', 245.00, 8.00, 11.00, 29.00, 450.00, 180, '一个',
 '[{"label":"个","grams":180}]', 'GLUTEN,EGG', 1, 'SEED', 1, 0, NOW(), NOW()),
('蛋糕', '奶油蛋糕,小蛋糕,蛋糕一块', 'SNACK', 348.00, 8.00, 15.00, 47.00, 300.00, 100, '一块',
 '[{"label":"块","grams":100},{"label":"个","grams":80}]', 'GLUTEN,EGG,MILK', 1, 'SEED', 1, 0, NOW(), NOW()),
('苏打饼干', '饼干,咸饼干', 'SNACK', 408.00, 8.00, 12.70, 66.00, 600.00, 30, '一包',
 '[{"label":"包","grams":30},{"label":"片","grams":6},{"label":"袋","grams":100}]', 'GLUTEN', 1, 'SEED', 1, 0, NOW(), NOW()),
('虾仁', '虾,基围虾,大虾,虾仁一份', 'PROTEIN', 93.00, 18.60, 0.80, 2.80, 165.00, 100, '一份',
 '[{"label":"份","grams":100},{"label":"只","grams":10}]', 'SHELLFISH', 1, 'SEED', 1, 0, NOW(), NOW());