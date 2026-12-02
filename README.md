HexGL
=========

Source code of [HexGL](http://hexgl.bkcore.com), the futuristic HTML5 racing game by [Thibaut Despoulain](http://bkcore.com)

## Branches
  * **[Master](https://github.com/BKcore/HexGL)** - Public release (stable).

## License

Unless specified in the file, HexGL's code and resources are now licensed under the *MIT License*.

## Installation

	npm install
	npm start

Then open `http://localhost:8000` or go directly to the game at
`http://localhost:8000/game`.

## Online leaderboard development

The account and shared leaderboard API use SQLite. Set `DATABASE_PATH` to a
persistent SQLite file when deploying behind HTTPS. Set `TRUST_PROXY_HOPS` to
the number of trusted reverse-proxy hops if applicable. Passwords are stored as
salted scrypt hashes; email verification and password recovery are not
implemented. Race times are submitted by the browser and are not cheat-resistant.

To use full size textures, swap the two textures/ and textures.full/ directories.

## Note

The development of HexGL is in a hiatus for now until I find some time and interest to work on it again.
That said, feel free to post issues, patches, or anything to make the game better and I'll gladly review and merge them.
