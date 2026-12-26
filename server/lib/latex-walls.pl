# The walls round one compile (docs/adr/0088; latex-run.js): from here on the process may open only
# the folder it starts in, to read and write, and the paths named, to read and run; then it becomes pdfTeX.
#   perl latex-walls.pl <path to read>... -- <command> <argument>...
# Linux's Landlock (5.13 or later) does it, which needs no privilege and can't be undone by what runs
# inside. Perl because it can make these three system calls and the image has it already (Debian's own
# tools need it). Where the kernel has no Landlock, or anything here fails, it exits 125 and runs nothing.
use strict;
use warnings;
use Fcntl qw(O_RDONLY);

# The same numbers on every architecture.
my ($CREATE, $ADD, $RESTRICT) = (444, 445, 446);
# What Landlock can govern of files, by its version: every right it has, 13 at first.
my @RIGHTS = (0, 0x1fff, 0x3fff, 0x7fff, 0x7fff, 0xffff);
my ($RUN, $WRITE, $READ, $LIST, $REMOVE, $MAKE, $CUT) = (0x1, 0x2, 0x4, 0x8, 0x30, 0x180, 0x4000);

sub refuse { exit 125 }

# Lets everything under $path be used as $rights says; a path that isn't there needs nothing.
sub allow {
    my ($rules, $path, $rights) = @_;
    sysopen(my $at, $path, O_RDONLY) or return;
    $rights &= ~($LIST | $REMOVE | $MAKE) unless -d $at;
    syscall($ADD, $rules, 1, pack('Ql', $rights, fileno($at)), 0) == 0 or refuse();
}

my @read;
push @read, shift @ARGV while @ARGV && $ARGV[0] ne '--';
shift @ARGV;

my $version = syscall($CREATE, 0, 0, 1);
refuse() if $version < 1;
my $all = $RIGHTS[$version > 5 ? 5 : $version];
# Files; from version 4, TCP too; from 6, signals and abstract sockets: none of those is allowed.
my $governed = pack('Q', $all);
$governed .= pack('Q', 3) if $version >= 4;
$governed .= pack('Q', 3) if $version >= 6;
my $rules = syscall($CREATE, $governed, length $governed, 0);
refuse() if $rules < 0;
allow($rules, '.', ($WRITE | $READ | $LIST | $REMOVE | $MAKE | $CUT) & $all);
allow($rules, $_, $RUN | $READ | $LIST) for @read;
syscall($RESTRICT, $rules, 0) == 0 or refuse();
no warnings 'exec';
exec { $ARGV[0] } @ARGV or refuse();
