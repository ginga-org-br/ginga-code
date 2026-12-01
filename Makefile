MAKEFLAGS += -s --no-print-directory
.DEFAULT_GOAL := help
$(if $(filter Windows_NT,$(OS)),$(if $(shell where printf 2>nul),,$(error coreutils is not installed. Please run: winget install coreutils)))

.PHONY: help deps build test clean run-vscode-with-extension-only

help:
	@printf "%s\n" \
		"Usage: make [target]" \
		"" \
		"Targets:" \
		"  deps                             Install npm dependencies" \
		"  build                            Build the VS Code extension package" \
		"  test                             Run extension tests" \
		"  clean                            Clean up temporary test and package files" \
		"  run-vscode-with-extension-only   Run VS Code in examples/ folder with only this extension loaded"

deps:
	npm install --no-audit --no-fund

build:
	rm -f *.vsix
	npx --yes @vscode/vsce package

test:
	node test/extension.test.js

clean:
	rm -rf .vscode-test
	rm -f *.vsix

run-vscode-with-extension-only: build
	node scripts/setup-vscode-test.js examples
