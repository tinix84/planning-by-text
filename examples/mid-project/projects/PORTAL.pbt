+PORTAL.login "Login and accounts" ~200h ?DEV 2027-03..2027-04 done:100%
# Estimated at 240 h. The team now judges that 180 h remain, which replaces the estimate for planning.
+PORTAL.orders "Order history" ~240h left:180h ?DEV 2027-04..2027-07
# Should have finished in May. The remaining hours have no working days left.
+PORTAL.import "Import old customers" ~120h left:40h ?DEV 2027-04..2027-05
+PORTAL.review "Security review" ~60h ?DEV profile:Security_reviewer 2027-07
+PORTAL.test "Acceptance test" ~160h ?QA after:.orders,.import,.review 2027-08
