start:
	node server.mjs
test:
	node --test tests/*.test.mjs

# BEGIN DATA MAINTENANCE — Windows; existing targets are preserved.
MAINTAIN_EXISTING_TARGETS := start test
include ../../04-tools/admin/project-maintenance/maintenance.mk
# END DATA MAINTENANCE
