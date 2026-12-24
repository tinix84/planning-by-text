# Invented company and people. Read this plan as of 2027-06-15: some work is done and some is late.
# lint examples/mid-project --as-of 2027-06-15
calendar CH 8h/d 164h/m
role DEV "Development"
role QA "Quality assurance"
person @omar  "Omar Example"  role:DEV loc:CH
person @priya "Priya Example" role:DEV loc:CH
person @quinn "Quinn Example" role:QA  loc:CH cap:50%
competency API "API design"
competency SEC "Security review"
profile Security_reviewer "Security reviewer" API:2 SEC:3
assessment @omar  active:true API:3 SEC:1
assessment @priya active:true API:3 SEC:3
# Quinn has no assessment, so `pbt match` lists the levels as unknown, never as zero skill.
project +PORTAL "Customer portal" 2027-03..2027-08 ~900h loc:CH
