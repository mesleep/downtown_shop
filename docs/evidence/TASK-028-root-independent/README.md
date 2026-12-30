# TASK-028 independent actual eight-direction keyboard comparison
Same isolated Chrome/H5 scene input script on real Cocos 027B then 028; did not read any existing player save. Each direction held to steady state, measured actual ground dx/dy over valid 60Hz fixed substeps, projected to design-pixel screen speeds. The story dialog at 08:05 was resolved in the test context when present, then movement was rechecked. No collision/paused samples used. Each direction had at least five valid baseline and six revised samples.
|Direction group|027B before (design px/s)|028 after|
|---|---:|---:|
|Up/Down|61.094|86.400|
|Left/Right|122.188|86.400|
|All 4 diagonals|77.279|86.400|
|Max/min|2.000|1.000|
All eight revised directions align with input (cosine 1), corresponding sprite columns 4/0/6/2/5/1/3/7; after release locomotion idle; zero browser/HTTP errors in both. Full raw rows and actual substep metrics in baseline-results.json and revised-results.json. This is screen design-pixel speed, not physical display pixel speed, and not NPC time/ground units. Both tested builds are isolated preview paths on origin 18029; original user profile was not accessed.
Re-run with Node 24 and local playwright-core: `ISO_URL=http://127.0.0.1:18029/town-shop-028/ OUT=/tmp/iso028-revised node verify-eight-directions.cjs`.
