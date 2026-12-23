+DELTA.design "Design" ~80h ?HW 2027-01..2027-02-30
+DELTA.build "Build" ~120h ?HW:70% ?HW:50% 2027-03
+DELTA.trial "Trial" ~40h ?HW after:.biuld 2027-04
+DELTA.cycle_a "Depends on B" ~8h ?HW after:.cycle_b
+DELTA.cycle_b "Depends on A" ~8h ?HW after:.cycle_a
