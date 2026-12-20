.PHONY: start test clean clean-apply

start:
	node server.mjs

test:
	node --test tests/*.test.mjs

# Dry run: lists junk (node_modules, runtime, logs, OS files). Nothing is deleted.
clean:
	node scripts/clean.mjs

clean-apply:
	node scripts/clean.mjs --apply
