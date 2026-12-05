# -*- coding: utf-8 -*-
"""Shared helpers for the site tools. Standard library only."""
import glob, html, json, os, re, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Z = os.path.join(ROOT, 'zite_deployment')
EN_HOST = 'https://agentictradestandard.org'
SV_HOST = 'https://agenthandelstandard.se'
GH = 'https://github.com/LinespottingOrg/AgentHandelStandard'
VERSION = open(os.path.join(ROOT, 'VERSION'), encoding='utf-8').read().strip()
SEMVER = VERSION.split('-')[0]          # 1.3.0
TODAY = '2026-12-05'


def rd(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def wr(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(s)


def esc(s):
    return html.escape(s, quote=True)


def all_html():
    return sorted(glob.glob(Z + '/**/*.html', recursive=True))


def is_sv(path):
    rel = os.path.relpath(path, Z).replace(os.sep, '/')
    return rel.startswith('sv/')
