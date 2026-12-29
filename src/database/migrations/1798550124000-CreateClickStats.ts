import { MigrationInterface, QueryRunner } from 'typeorm';

// Pre-aggregated click counts: one row per link, day, browser, OS, device and referrer host.
// Deliberately no IP address and no raw user-agent column: we store coarse categories only.
export class CreateClickStats1798550124000 implements MigrationInterface {
  name = 'CreateClickStats1798550124000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE TABLE "click_stats" (' +
        '"url_id" uuid NOT NULL, ' +
        '"day" date NOT NULL, ' +
        '"browser" varchar(20) NOT NULL, ' +
        '"os" varchar(20) NOT NULL, ' +
        '"device" varchar(10) NOT NULL, ' +
        '"referrer_host" varchar(255) NOT NULL DEFAULT \'\', ' +
        '"clicks" bigint NOT NULL DEFAULT 0, ' +
        'CONSTRAINT "PK_click_stats" PRIMARY KEY ("url_id", "day", "browser", "os", "device", "referrer_host"), ' +
        'CONSTRAINT "FK_click_stats_url" FOREIGN KEY ("url_id") REFERENCES "urls"("id") ON DELETE CASCADE)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "click_stats"');
  }
}
