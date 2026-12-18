.PHONY: install test serve clean

PY ?= python3

install:
	$(PY) -m pip install -e .

test:
	node --test test/*.test.mjs

serve:
	$(PY) -m hippo.cli serve

clean:
	rm -rf .pytest_cache **/__pycache__ *.egg-info
