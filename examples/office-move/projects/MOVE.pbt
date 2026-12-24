# The moving weekend is fixed: 12 and 13 June 2027. The tool counts no weekend work,
# so the hours are planned on Friday 11 and Monday 14 June.
# Staff pack their own desks and a moving company does the lifting. Only the team's own hours are listed.
+MOVE.lead "Coordinate suppliers and staff" ~160h ?LEAD 2027-03..2027-06
+MOVE.fitout "Fit out the new office" ~150h ?FAC 2027-03..2027-05
+MOVE.network "Install and test the network" ~120h ?IT 2027-04..2027-05
+MOVE.pack "Pack and label shared equipment" ~8h ?FAC after:.fitout 2027-06-07..2027-06-10
+MOVE.weekend "Move furniture and equipment" ~20h ?FAC:50% ?IT:50% after:.pack,.network 2027-06-11..2027-06-14
+MOVE.handover "Fix defects and return the old keys" ~24h ?FAC after:.weekend 2027-06-15..2027-06-30
