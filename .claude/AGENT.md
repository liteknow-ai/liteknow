# LiteKnow Agent Guide

## SQL 脚本规划

- 命名格式：`NN__description.sql`，`NN` 为两位数字序号（01, 02, 03...）
- DDL 和数据分离：`01__init_ddl.sql`（建表/索引/ALTER TABLE）、`02__init_data.sql`（INSERT 数据）
- **初装脚本**：`db/install/<version>/<dbtype>/`，从头搭建数据库，完整 DDL + 种子数据
- **升级脚本**：`db/upgrade/<version>/<dbtype>/`，从上一版本升级到当前版本，只含增量
- 每个版本独立目录
- 禁止在 DDL 中混入 DML（反之亦然）
