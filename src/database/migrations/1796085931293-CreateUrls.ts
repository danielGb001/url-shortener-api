import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateUrls1796085931293 implements MigrationInterface {
    name = 'CreateUrls1796085931293'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "urls" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "original_url" text NOT NULL, "short_code" character varying(30) NOT NULL, "is_custom" boolean NOT NULL DEFAULT false, "expires_at" TIMESTAMP WITH TIME ZONE, "is_active" boolean NOT NULL DEFAULT true, "click_count" bigint NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_e1d29d724dddebbdae878d3f494" UNIQUE ("short_code"), CONSTRAINT "CHK_urls_short_code_length" CHECK (char_length("short_code") BETWEEN 3 AND 30), CONSTRAINT "PK_eaf7bec915960b26aa4988d73b0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_urls_user_created" ON "urls"  ("user_id", "created_at") `);
        await queryRunner.query(`ALTER TABLE "urls" ADD CONSTRAINT "FK_5b194a4470977b71ff490dfc64b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "urls" DROP CONSTRAINT "FK_5b194a4470977b71ff490dfc64b"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_urls_user_created"`);
        await queryRunner.query(`DROP TABLE "urls"`);
    }

}
