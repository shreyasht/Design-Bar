import java.util.*;

class Solution {
    public int largestBed(int[][] grid) {
        int best = 0;
        for (int r = 0; r < grid.length; r++) {
            for (int c = 0; c < grid[0].length; c++) {
                if (grid[r][c] == 0) continue;
                Deque<int[]> todo = new ArrayDeque<>();
                todo.push(new int[] {r, c});
                grid[r][c] = 0;
                int size = 0;
                while (!todo.isEmpty()) {
                    int[] at = todo.pop();
                    size++;
                    for (int[] d : new int[][] {{0, 1}, {1, 0}, {0, -1}, {-1, 0}}) {
                        int y = at[0] + d[0];
                        int x = at[1] + d[1];
                        if (y < 0 || x < 0 || y >= grid.length || x >= grid[0].length || grid[y][x] == 0) continue;
                        grid[y][x] = 0;
                        todo.push(new int[] {y, x});
                    }
                }
                best = Math.max(best, size);
            }
        }
        return best;
    }
}
