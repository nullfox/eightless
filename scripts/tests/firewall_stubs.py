"""Stand-ins for nft, iptables and systemctl, written onto PATH by test_firewall.py.

They keep their state in $FIREWALL_STUB_STATE and append every call to $FIREWALL_STUB_LOG. Each one
models only the behavior the firewall scripts depend on, including the errors the real commands give for
a missing rule, chain or table, so a script that skips its existence checks fails here too.
"""

NFT = r'''
import os, sys

state = os.path.join(os.environ['FIREWALL_STUB_STATE'], 'nft.table')
with open(os.environ['FIREWALL_STUB_LOG'], 'a') as log:
    log.write('nft ' + ' '.join(sys.argv[1:]) + '\n')
arguments = sys.argv[1:]
table = ['inet', 'free_sleep']


def loaded():
    return open(state).read() if os.path.exists(state) else None


if arguments[:1] == ['-f']:
    content = open(arguments[1]).read()
    if 'table inet free_sleep {' not in content:
        sys.exit('stub nft: no table definition')
    marker = 'delete table inet free_sleep\n'
    if marker in content:
        # The add-then-delete prelude replaces the table in the same transaction.
        new_state = content.split(marker, 1)[1]
    else:
        # Without it, real nft adds the rules to the table that is already loaded.
        new_state = (loaded() or '') + content
    open(state, 'w').write(new_state)
elif arguments == ['list', 'ruleset']:
    sys.stdout.write(loaded() or '')
elif arguments[:2] == ['list', 'table'] and arguments[2:] == table:
    if loaded() is None:
        sys.exit('Error: No such file or directory')
    sys.stdout.write(loaded())
elif arguments[:2] == ['delete', 'table'] and arguments[2:] == table:
    if loaded() is None:
        sys.exit('Error: No such file or directory')
    os.remove(state)
else:
    sys.exit('stub nft: unsupported arguments')
'''

IPTABLES = r'''
import copy, json, os, shlex, sys

name = os.path.basename(sys.argv[0])
family = 'ip6tables' if name.startswith('ip6') else 'iptables'
state = os.path.join(os.environ['FIREWALL_STUB_STATE'], family + '.json')
with open(os.environ['FIREWALL_STUB_LOG'], 'a') as log:
    log.write(name + ' ' + ' '.join(sys.argv[1:]) + '\n')
BUILT_IN = ('INPUT', 'FORWARD', 'OUTPUT')
TERMINAL = ('ACCEPT', 'DROP', 'RETURN', 'REJECT')
chains = json.load(open(state)) if os.path.exists(state) else {chain: [] for chain in BUILT_IN}


class Failure(Exception):
    pass


def check_target(table, rule):
    words = rule.split()
    if '-j' in words:
        target = words[words.index('-j') + 1]
        if target not in TERMINAL and target not in table:
            raise Failure("Couldn't load target `%s'" % target)


def require_chain(table, chain):
    if chain not in table:
        raise Failure('No chain/target/match by that name.')


def execute(table, arguments):
    """Runs one iptables command against table and returns its exit code."""
    if arguments[:2] == ['-t', 'nat']:
        # The scripts only ever flush the nat table, and nothing here adds to it.
        return 0
    if len(arguments) == 1 and arguments[0] in ('-F', '-X', '-S'):
        return execute_all(table, arguments[0])
    option, chain, rest = arguments[0], arguments[1], arguments[2:]
    if option == '-C':
        return 0 if chain in table and ' '.join(rest) in table[chain] else 1
    require_chain(table, chain)
    if option in ('-I', '-A'):
        position = 0
        if option == '-I' and rest and rest[0].isdigit():
            position, rest = int(rest[0]) - 1, rest[1:]
        rule = ' '.join(rest)
        check_target(table, rule)
        if option == '-A':
            position = len(table[chain])
        table[chain].insert(position, rule)
    elif option == '-D':
        rule = ' '.join(rest)
        if rule not in table[chain]:
            raise Failure('Bad rule (does a matching rule exist in that chain?).')
        table[chain].remove(rule)
    elif option == '-F':
        table[chain] = []
    elif option == '-X':
        referenced = any(rule.split()[-1] == chain for rules in table.values() for rule in rules)
        if chain in BUILT_IN or table[chain] or referenced:
            raise Failure('Directory not empty / chain in use')
        del table[chain]
    elif option == '-S':
        print('-N ' + chain if chain not in BUILT_IN else '-P %s ACCEPT' % chain)
        for rule in table[chain]:
            print('-A %s %s' % (chain, rule))
    else:
        raise Failure('stub: unsupported option ' + option)
    return 0


def execute_all(table, option):
    """-F, -X and -S without a chain: every chain (for -X, every user chain)."""
    if option == '-F':
        for chain in table:
            table[chain] = []
    elif option == '-X':
        for chain in [chain for chain in table if chain not in BUILT_IN]:
            execute(table, ['-X', chain])
    else:
        for chain in list(table):
            execute(table, ['-S', chain])
    return 0


def save_text(table):
    lines = ['*filter']
    lines += [':%s ACCEPT [0:0]' % chain if chain in BUILT_IN else ':%s - [0:0]' % chain for chain in table]
    lines += ['-A %s %s' % (chain, rule) for chain in table for rule in table[chain]]
    return '\n'.join(lines + ['COMMIT']) + '\n'


try:
    if name.endswith('-save'):
        sys.stdout.write(save_text(chains))
        sys.exit(0)
    if name.endswith('-restore'):
        if '--noflush' not in sys.argv[1:]:
            raise Failure('stub: restore without --noflush would replace every chain')
        working = copy.deepcopy(chains)
        for line in sys.stdin.read().splitlines():
            if not line or line.startswith('#') or line == '*filter':
                continue
            if line == 'COMMIT':
                chains = working
            elif line.startswith(':'):
                # Legacy iptables-restore --noflush empties a declared user chain that already exists.
                working[line[1:].split()[0]] = []
            else:
                execute(working, shlex.split(line))
        json.dump(chains, open(state, 'w'))
        sys.exit(0)
    code = execute(chains, sys.argv[1:])
    json.dump(chains, open(state, 'w'))
    sys.exit(code)
except Failure as error:
    sys.exit('%s: %s' % (name, error))
'''

SYSTEMCTL = r'''
import os, sys

with open(os.environ['FIREWALL_STUB_LOG'], 'a') as log:
    log.write('systemctl ' + ' '.join(sys.argv[1:]) + '\n')
'''
