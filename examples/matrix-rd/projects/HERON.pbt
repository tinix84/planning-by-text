# Demand, written by the Heron project manager.
+HERON.manage "Project management" ~400h ?PM
+HERON.concept "Cabinet concept" ~200h ?POW:60% ?MECH:40% 2027-03..2027-04
+HERON.power "Power modules" ~900h ?POW after:.concept 2027-05..2027-09
+HERON.software "Load management software" ~700h ?SW after:.concept 2027-05..2027-10
+HERON.cabinet "Cabinet mechanics" ~420h ?MECH after:.concept 2027-05..2027-08
+HERON.site "Pilot site test" ~240h ?TEST after:.power,.cabinet,.software 2027-11..2027-12
@dario +HERON.power 80% 2027-05..2027-09
@hana  +HERON.site 70% 2027-11..2027-12
