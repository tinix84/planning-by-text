# Invented company, people and projects. A power-electronics group shares nine people across three projects.
calendar CH 8h/d 164h/m
calendar DE 7h/d 145h/m
role PM "Project management"
role POW "Power electronics"
role SW "Embedded software"
role MECH "Mechanical design"
role TEST "Validation"

person @ana    "Ana Example"    role:PM       loc:CH
person @ben    "Ben Example"    role:POW      loc:CH
person @chloe  "Chloe Example"  role:POW,TEST loc:CH cap:80%
person @dario  "Dario Example"  role:POW      loc:DE
person @emil   "Emil Example"   role:SW       loc:CH
person @fatima "Fatima Example" role:SW       loc:DE
person @goran  "Goran Example"  role:MECH     loc:CH cap:60%
person @hana   "Hana Example"   role:TEST     loc:CH
person @ivo    "Ivo Example"    role:TEST     loc:DE

project +FALCON "Falcon 11 kW wall charger"     2027-01..2027-09 #customer loc:CH
project +HERON  "Heron fleet charging cabinet"  2027-03..2027-12 #customer loc:CH
project +WREN   "Wren converter research"       2027-01..2027-06 #research loc:CH
