-- Fase 5A (Pasal 21): Perluas kolom assessor_passcode agar menampung hash scrypt (bukan plaintext)
ALTER TABLE "units" ALTER COLUMN "assessor_passcode" TYPE varchar(255);

