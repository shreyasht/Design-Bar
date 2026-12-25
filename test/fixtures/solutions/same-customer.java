class Solution {
    public int countPeople(int n, int[][] matches) {
        int[] parent = new int[n];
        for (int i = 0; i < n; i++) parent[i] = i;
        int people = n;
        for (int[] match : matches) {
            int a = find(parent, match[0]);
            int b = find(parent, match[1]);
            if (a == b) continue;
            parent[a] = b;
            people--;
        }
        return people;
    }

    private int find(int[] parent, int account) {
        while (parent[account] != account) {
            parent[account] = parent[parent[account]];
            account = parent[account];
        }
        return account;
    }
}
