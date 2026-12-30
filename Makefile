.PHONY: test check
test:
	npm test
	npm run test:python

check: test
	npm run check:pack
