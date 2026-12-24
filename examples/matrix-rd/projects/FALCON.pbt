# Demand, written by the Falcon project manager.
+FALCON.manage "Project management" ~440h ?PM
+FALCON.power "Power stage"
+FALCON.power.design    "Schematic and magnetics"  ~420h ?POW  2027-01..2027-03
# Two weeks of parts delivery sit between design and prototype.
+FALCON.power.prototype "Build and bring up prototype" ~300h ?POW:70% ?TEST:30% after:.design 2027-04-12..2027-05
+FALCON.software "Control software"
+FALCON.software.control "Control loop"          ~360h ?SW 2027-02..2027-05
+FALCON.software.comms   "Vehicle communication" ~280h ?SW after:.control 2027-06..2027-07
+FALCON.housing "Housing and cooling" ~260h ?MECH 2027-02..2027-05
+FALCON.qualify "Environmental qualification" ~480h ?TEST after:.power.prototype,.software.comms,.housing 2027-08..2027-09
# Requests to the line managers.
@ivo +FALCON.qualify 60% 2027-08..2027-09
