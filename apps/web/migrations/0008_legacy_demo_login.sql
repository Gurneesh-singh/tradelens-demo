UPDATE users
SET email = 'aarav@local.tradelens',
    password_hash = 'scrypt$4b054b54a6543883ce843a802b7b3792$da5426e63d4ee3f7da611ea45cb94601df1e02822b34d03d63559433c4d29cc5101990531cb2ffa2674c1258e2dd6036e1bf3414c7dc9821c73515a4ecd8875f'
WHERE id = 'demo-user-aarav'
  AND email = 'aarav@example.invalid';
